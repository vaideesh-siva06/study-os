import { NextRequest, NextResponse } from "next/server";
import { modelName } from "@/lib/ollama";
import { getUid } from "@/lib/materials";
import { searchWeb as runWebSearch, webContext } from "@/lib/websearch";
import { parseSpec, renderVideo, videoReady } from "@/lib/video";
import { buildContext, classifySubject, describeImages, FLASHCARD_CONTEXT_CHUNKS, GUIDE_CONTEXT_CHUNKS, formatGuide, formatQuiz, formatSet, orchestrate, runFlashcardAgent, runGuideAgent, runQuizAgent, runVideoAgent, sourcesFromContext, streamGeneralAgent, streamSubjectAgent, isReasoningSubject, streamVisionAgent, stripImages, type Msg } from "@/lib/agents";

/**
 * Responds with newline-delimited JSON events so the browser can show progress:
 *   {type:"status", text}  a step the tutor is doing ("Searching notes.pdf")
 *   {type:"delta", text}   a piece of the streamed answer
 *   {type:"result", ...}   a finished flashcard set / quiz / guide (the browser saves it)
 *   {type:"error", error}
 */
export async function POST(req: NextRequest) {
  const uid = await getUid(req);
  if (!uid) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { messages, voice } = (await req.json()) as { messages?: Msg[]; voice?: boolean };
  if (!Array.isArray(messages) || !messages.length) {
    return NextResponse.json({ error: "No messages provided" }, { status: 400 });
  }

  // Images: only real image data URLs of a sane size; keep the 3 most recent image messages so follow-ups still see them.
  const IMG = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/;
  let budget = 12 * 1024 * 1024;
  let imageMsgs = 0;
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (!m.images?.length) continue;
    const ok = m.role === "user" ? m.images.slice(0, 4).filter((u) => typeof u === "string" && IMG.test(u) && u.length < 5 * 1024 * 1024) : [];
    if (++imageMsgs > 3 || ok.reduce((n, u) => n + u.length, 0) > budget) {
      m.images = undefined;
      if (m.role === "user") m.text = `${m.text}\n[an earlier image is no longer attached]`.trim();
    } else {
      budget -= ok.reduce((n, u) => n + u.length, 0);
      m.images = ok.length ? ok : undefined;
    }
  }
  const lastMsg = messages[messages.length - 1];
  const hasImages = messages.some((m) => m.images?.length);
  const newImage = lastMsg.role === "user" && Boolean(lastMsg.images?.length); // an image sent with this very message
  let textMessages = stripImages(messages); // what every non-vision agent sees

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: object) => controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
      const status = (text: string) => send({ type: "status", text });
      const model = (role: Parameters<typeof modelName>[0]) => send({ type: "model", name: modelName(role) }); // which model writes the reply
      const sourcesLine = (sources: string[]) => (sources.length ? `\n\n**Sources:** ${sources.join(", ")}` : "");

      /** Announce what is being searched for, run retrieval, then report only the files that matched. */
      const gather = async (question: string, k?: number) => {
        const topic = question.replace(/\s+/g, " ").trim();
        status(`Searching your materials for "${topic.length > 70 ? topic.slice(0, 70) + "…" : topic}"`);
        const context = await buildContext(uid, question, k);
        const sources = sourcesFromContext(context);
        if (sources.length) sources.forEach((f) => status(`Reading ${f}`));
        else status("Nothing relevant in your materials, using general knowledge");
        return { context, sources };
      };

      try {
        const askVision = async () => {
          status("Looking at your image");
          model("vision");
          const answer = await streamVisionAgent(messages, req.signal);
          for await (const chunk of answer) {
            const t = typeof chunk.content === "string" ? chunk.content : "";
            if (t) send({ type: "delta", text: t });
          }
          controller.close();
        };

        const lastText = [...messages].reverse().find((m) => m.role === "user")?.text ?? "";
        status("Understanding your request");
        const { agent: route, subject: routedSubject, searchMaterials, searchWeb, refersToImage } = await orchestrate(messages);

        console.log(`[tutor] routed: agent=${route} subject=${routedSubject} searchMaterials=${searchMaterials} searchWeb=${searchWeb} refersToImage=${refersToImage}`);
        let subject = routedSubject;

        // An image is only relevant to a new image message, or to a follow-up that actually depends on an earlier one.
        const usesImage = newImage || (hasImages && refersToImage);

        // The router can't see images, so read the image first: its text feeds whichever agent answers
        // (subject tutor, video, flashcards, quiz, guide), and for a plain question it reveals the subject.
        let question = lastText;
        let described = false;
        if (usesImage) {
          const imageMsg = newImage ? lastMsg : [...messages].reverse().find((m) => m.images?.length);
          if (imageMsg) {
            status(newImage ? "Reading your image" : "Looking back at your image");
            const description = await describeImages(imageMsg, req.signal);
            if (description) {
              described = true;
              question = `${lastText}\n\n[The student attached an image. Its contents:\n${description}]`.trim();
              textMessages = [...textMessages.slice(0, -1), { role: "user", text: question }];
              if (route === "general" && subject === "general") subject = await classifySubject(`${lastText}\n${description}`);
            }
          }
        }

        // An image question with no specific subject (or one we couldn't transcribe) is answered by the vision model itself.
        if (route === "general" && usesImage && (subject === "general" || !described)) {
          await askVision();
          return;
        }

        if (route === "video") {
          if (!(await videoReady())) {
            send({ type: "delta", text: "Video generation isn't set up on this machine yet. Follow `remotion/README.md` to install Remotion, then ask again." });
            controller.close();
            return;
          }
          const { context } = searchMaterials ? await gather(question) : { context: "" };
          let previous: { reply: string; error: string } | undefined;
          for (let attempt = 1; attempt <= 3; attempt++) {
            if (req.signal.aborted) return; // the student pressed Stop
            status(attempt === 1 ? "Planning the video" : `Fixing the video plan (attempt ${attempt} of 3)`);
            const reply = await runVideoAgent(textMessages, context, previous, req.signal);
            const parsed = parseSpec(reply);
            if (!parsed.ok) {
              console.error(`Video attempt ${attempt} rejected:`, parsed.error);
              previous = { reply, error: parsed.error };
              continue;
            }
            model("video");
            status("Rendering the video with narration (this can take a few minutes)");
            const r = await renderVideo(uid, parsed.spec, req.signal);
            if (r.ok) {
              send({ type: "result", kind: "video", text: "Here's a video walking through it. Ask me if you want a part explained differently.", videoId: r.id });
              controller.close();
              return;
            }
            if (req.signal.aborted) return;
            console.error(`Video attempt ${attempt} failed:`, r.error);
            previous = { reply, error: r.error };
          }
          send({ type: "delta", text: "Sorry, I couldn't get the video to render after a few tries. Try a simpler or more specific request, or ask me to explain it in text instead." });
          controller.close();
          return;
        }

        const specialist = {
          flashcards: { label: "Creating flashcards", k: FLASHCARD_CONTEXT_CHUNKS },
          quiz: { label: "Writing a practice quiz", k: FLASHCARD_CONTEXT_CHUNKS },
          guide: { label: "Writing a study guide", k: GUIDE_CONTEXT_CHUNKS },
        }[route as string];

        if (specialist) {
          try {
            const { context, sources } = await gather(question, specialist.k);
            status(specialist.label);
            model(route as "flashcards" | "quiz" | "guide");
            if (route === "flashcards") {
              const set = await runFlashcardAgent(question, context);
              send({ type: "result", kind: "flashcards", text: formatSet(set) + sourcesLine(sources), set });
            } else if (route === "quiz") {
              const quiz = await runQuizAgent(question, context);
              send({ type: "result", kind: "quiz", text: formatQuiz(quiz) + sourcesLine(sources), quiz });
            } else {
              const guide = await runGuideAgent(question, context);
              send({ type: "result", kind: "guide", text: formatGuide(guide), guide });
            }
            controller.close();
            return;
          } catch (e) {
            console.error(`${route} agent failed, falling back to general agent:`, e);
          }
        }

        // Only search the student's materials when the question could use them.
        const { context, sources } = searchMaterials ? await gather(question) : { context: "", sources: [] as string[] };
        let webCtx = "";
        if (searchWeb && process.env.LANGSEARCH_API_KEY) {
          status("Searching the web");
          const results = await runWebSearch(lastText, 4, req.signal, /\b(latest|news|today|tonight|right now|last (night|game|match)|yesterday|scores?|who (won|is winning)|weather|stock price|current)\b/i.test(lastText) ? "oneWeek" : /\b(recent(ly)?|this (week|month|season)|last (week|season)|standings)\b/i.test(lastText) ? "oneMonth" : "noLimit");
          webCtx = webContext(results);
          results.forEach((r) => status(`Reading ${r.title}`));
        }
        // Subject specialists (math/science on a reasoning model). Voice keeps the fast general model.
        let reply = "";
        let streamed = false;
        if (subject !== "general" && !voice) {
          try {
            status(isReasoningSubject(subject) ? `Working through it with the ${subject} tutor` : `Writing the answer with the ${subject === "cs" ? "coding" : subject} tutor`);
            model(subject);
            let announced = false;
            const answer = await streamSubjectAgent(subject, textMessages, context + webCtx, req.signal, () => {
              if (!announced) status("Thinking it through step by step");
              announced = true;
            });
            for await (const t of answer) {
              streamed = true;
              reply += t;
              send({ type: "delta", text: t });
            }
          } catch (e) {
            if (req.signal.aborted || streamed) throw e;
            console.error(`${subject} tutor failed, falling back to general agent:`, e);
          }
        }
        if (!streamed) {
          status("Writing the answer");
          model("general");
          const answer = await streamGeneralAgent(textMessages, context + webCtx, req.signal, Boolean(voice));
          let thinkingShown = false;
          for await (const chunk of answer) {
            if (!thinkingShown && !reply && chunk.additional_kwargs?.reasoning_content) {
              thinkingShown = true;
              status("Thinking it through");
            }
            const t = typeof chunk.content === "string" ? chunk.content : "";
            if (t) {
              reply += t;
              send({ type: "delta", text: t });
            }
          }
        }
        // List a source only if the answer actually refers to it.
        const used = sources.filter((f) => reply.toLowerCase().includes(f.toLowerCase()));
        if (!voice && used.length) send({ type: "delta", text: sourcesLine(used) });
        controller.close();
      } catch (e) {
        console.error("Tutor error:", e);
        try {
          send({ type: "error", error: "The tutor model is unavailable. Is Ollama running (and is the vision model pulled, if you sent an image)?" });
          controller.close();
        } catch {}
      }
    },
  });

  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
}
