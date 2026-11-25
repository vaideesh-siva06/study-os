"use client";

import { useEffect, useState } from "react";
import { useConfirm } from "@/components/ConfirmModal";
import { FiArrowLeft, FiArrowRight, FiCheckSquare, FiRepeat, FiSend, FiTrash2 } from "react-icons/fi";
import { api, apiError } from "@/lib/api";
import { deleteQuiz, listQuizzes, saveAttempt, saveQuiz, type SavedQuiz } from "@/lib/quizzes";
import FilePicker from "@/components/FilePicker";
import PageHeader from "@/components/PageHeader";
import SpinningStar from "@/components/SpinningStar";
import { Reveal } from "../../components/motion";

const tones = ["bg-coral/70", "bg-sky", "bg-lemon", "bg-mint"];
const LETTERS = "ABCD";

export default function QuizzesPage() {
  const [ask, confirmModal] = useConfirm();
  const [quizzes, setQuizzes] = useState<SavedQuiz[]>([]);
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState<string | null>(null);
  const [i, setI] = useState(0); // current question
  const [picked, setPicked] = useState<number | null>(null); // option chosen for the current question
  const [score, setScore] = useState(0);
  const [done, setDone] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [fileIds, setFileIds] = useState<string[]>([]); // empty = use all files
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    listQuizzes()
      .then((list) => {
        setQuizzes(list);
        // Linked from the planner: /dashboard/quizzes?open=<id> starts that quiz.
        const id = new URLSearchParams(window.location.search).get("open");
        if (id && list.some((q) => q.id === id)) setOpenId(id);
      })
      .catch((e) => setError(`Couldn't load your quizzes: ${e.message}`))
      .finally(() => setLoading(false));
  }, []);

  const open = quizzes.find((q) => q.id === openId) ?? null;

  const start = (id: string) => {
    setOpenId(id);
    setI(0);
    setPicked(null);
    setScore(0);
    setDone(false);
  };

  const choose = (n: number) => {
    if (!open || picked !== null) return;
    setPicked(n);
    if (n === open.questions[i].answerIndex) setScore((s) => s + 1);
  };

  const next = () => {
    if (!open) return;
    if (i + 1 >= open.questions.length) {
      setDone(true);
      // `score` already includes the last answer. Record the attempt for the dashboard's progress.
      saveAttempt(open.id, open.title, score, open.questions.length).catch((e) => setError(`Couldn't save your score: ${e.message}`));
    } else {
      setI(i + 1);
      setPicked(null);
    }
  };

  const remove = async (id: string) => {
    if (!(await ask("Delete this quiz?"))) return;
    try {
      await deleteQuiz(id);
      setQuizzes((q) => q.filter((x) => x.id !== id));
    } catch (e) {
      setError(`Couldn't delete: ${(e as Error).message}`);
    }
  };

  const generate = async (e: React.FormEvent) => {
    e.preventDefault();
    const request = prompt.trim();
    if (!request || generating) return;
    setGenerating(true);
    setError("");
    try {
      // The quiz agent (Ollama + your uploaded materials) writes the quiz.
      const { data } = await api.post("/quizzes", { prompt: request, materialIds: fileIds }, { timeout: 120000 });
      const saved = await saveQuiz(data.quiz); // persist to Firestore
      setQuizzes((q) => [saved, ...q]);
      setPrompt("");
    } catch (err) {
      setError(err instanceof Error && !("response" in err) ? err.message : apiError(err, "Couldn't generate a quiz."));
    } finally {
      setGenerating(false);
    }
  };

  // Quiz view
  if (open) {
    const total = open.questions.length;
    const q = open.questions[i];
    return (
      <main className="px-5 pb-28 pt-8 md:px-10 md:pb-12">
      {confirmModal}
        <div className="mx-auto max-w-3xl space-y-6">
          <button type="button" onClick={() => setOpenId(null)} className="inline-flex cursor-pointer items-center gap-2 font-mono text-xs font-bold uppercase text-indigo hover:underline">
            <FiArrowLeft /> All quizzes
          </button>
          <PageHeader title={open.title} subtitle={`${total} questions`} />

          {done ? (
            <Reveal variant="scale">
              <div className="rounded-3xl border-2 border-ink bg-white p-8 text-center shadow-[8px_8px_0_var(--color-ink)]">
                <p className="font-mono text-xs font-bold uppercase tracking-widest text-ink/50">Your score</p>
                <p className="mt-2 font-serif text-5xl font-black">{score} / {total}</p>
                <p className="mt-2 text-ink/70">{Math.round((score / total) * 100)}% correct</p>
                <div className="mt-6 flex justify-center gap-3">
                  <button type="button" onClick={() => start(open.id)} className="flex cursor-pointer items-center gap-2 rounded-xl border-2 border-ink bg-indigo px-5 py-2.5 font-bold text-white shadow-[3px_3px_0_var(--color-ink)]"><FiRepeat /> Retake</button>
                  <button type="button" onClick={() => setOpenId(null)} className="cursor-pointer rounded-xl border-2 border-ink bg-white px-5 py-2.5 font-bold shadow-[3px_3px_0_var(--color-ink)]">Back to quizzes</button>
                </div>
              </div>
            </Reveal>
          ) : (
            <Reveal variant="up">
              <div className="rounded-3xl border-2 border-ink bg-white p-6 shadow-[8px_8px_0_var(--color-ink)] md:p-8">
                <p className="font-mono text-xs font-bold uppercase tracking-widest text-ink/50">Question {i + 1} of {total}</p>
                <h2 className="mt-3 font-serif text-2xl font-black leading-snug">{q.question}</h2>

                <ul className="mt-5 space-y-2.5">
                  {q.options.map((o, n) => {
                    const answered = picked !== null;
                    const correct = n === q.answerIndex;
                    const style = !answered
                      ? "border-ink bg-white hover:-translate-y-0.5 hover:bg-lemon/40"
                      : correct
                        ? "border-ink bg-mint"
                        : n === picked
                          ? "border-ink bg-coral/60"
                          : "border-ink/30 bg-white text-ink/50";
                    return (
                      <li key={n}>
                        <button type="button" disabled={answered} onClick={() => choose(n)} className={`flex w-full cursor-pointer items-start gap-3 rounded-xl border-2 px-4 py-3 text-left font-medium transition disabled:cursor-default ${style}`}>
                          <span className="font-mono font-bold">{LETTERS[n]}</span>
                          <span>{o}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>

                {picked !== null && (
                  <div className="mt-5 rounded-xl border-2 border-ink bg-paper p-4 text-sm">
                    <p className="font-bold">{picked === q.answerIndex ? "Correct!" : `Not quite — the answer is ${LETTERS[q.answerIndex]}.`}</p>
                    <p className="mt-1 text-ink/80">{q.explanation}</p>
                    {q.source && <p className="mt-2 font-mono text-[11px] text-ink/50">Source: {q.source}</p>}
                    <button type="button" onClick={next} className="mt-4 flex cursor-pointer items-center gap-2 rounded-xl border-2 border-ink bg-indigo px-4 py-2 font-bold text-white">
                      {i + 1 >= total ? "See results" : "Next question"} <FiArrowRight />
                    </button>
                  </div>
                )}
              </div>
            </Reveal>
          )}
        </div>
      </main>
    );
  }

  // List view
  return (
    <main className="px-5 pb-28 pt-8 md:px-10 md:pb-12">
      {confirmModal}
      <div className="mx-auto max-w-3xl space-y-6">
        <PageHeader title="Practice Quizzes" subtitle="Pick a quiz to take, or ask the agent to make one from your materials." />

        <Reveal variant="up" delay={100}>
          <div className="space-y-3">
          <form onSubmit={generate} className="flex gap-2 rounded-2xl border-2 border-ink bg-white p-2 shadow-[4px_4px_0_var(--color-ink)]">
            <input
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Ask the agent to make a quiz, e.g. “8 questions on my lecture notes”"
              aria-label="Quiz generation prompt"
              className="min-w-0 flex-1 bg-transparent px-3 py-2 outline-none placeholder:text-ink/40"
            />
            <button type="submit" disabled={!prompt.trim() || generating} className="flex cursor-pointer items-center gap-2 rounded-xl border-2 border-ink bg-indigo px-4 py-2 font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">
              {generating ? <><SpinningStar className="text-lemon" />Generating…</> : <>Generate <FiSend aria-hidden /></>}
            </button>
          </form>
          <FilePicker value={fileIds} onChange={setFileIds} />
          </div>
        </Reveal>

        {error && <p role="alert" className="rounded-xl border-2 border-ink bg-coral/30 px-4 py-2 text-sm font-medium">{error}</p>}

        {loading ? (
          <p className="font-mono text-xs text-ink/55">Loading…</p>
        ) : quizzes.length === 0 ? (
          <p className="rounded-2xl border-2 border-dashed border-ink/40 p-6 text-center text-ink/60">No quizzes yet — ask the agent to make one from your materials.</p>
        ) : (
          <ul className="space-y-3">
            {quizzes.map((z, n) => (
              <li key={z.id} className="flex items-center gap-2 rounded-2xl border-2 border-ink bg-white shadow-[4px_4px_0_var(--color-ink)] transition hover:-translate-y-0.5">
                <button type="button" onClick={() => start(z.id)} className="flex min-w-0 flex-1 cursor-pointer items-center gap-4 p-4 text-left">
                  <span className={`grid size-11 shrink-0 place-items-center rounded-xl border-2 border-ink ${tones[n % tones.length]}`}><FiCheckSquare /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold">{z.title}</span>
                    <span className="font-mono text-[11px] text-ink/55">{z.questions.length} questions</span>
                  </span>
                  <FiArrowRight aria-hidden />
                </button>
                <button type="button" onClick={() => remove(z.id)} aria-label={`Delete ${z.title}`} className="mr-3 cursor-pointer rounded-lg p-2 hover:bg-coral/30"><FiTrash2 /></button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  );
}
