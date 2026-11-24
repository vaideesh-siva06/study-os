import { NextRequest, NextResponse } from "next/server";
import { promises as fs } from "fs";
import { getUid } from "@/lib/materials";
import { UUID_RE, videoPath } from "@/lib/video";

/** GET /api/videos/:id — streams the signed-in user's own rendered video (supports Range for seeking). */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const uid = await getUid(req);
  if (!uid) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!UUID_RE.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });

  let buf: Buffer;
  try {
    buf = await fs.readFile(videoPath(uid, id));
  } catch {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  const headers = { "Content-Type": "video/mp4", "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" };
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
  if (m && (m[1] || m[2])) {
    const start = m[1] ? Number(m[1]) : Math.max(0, buf.length - Number(m[2]));
    const end = m[1] && m[2] ? Math.min(Number(m[2]), buf.length - 1) : buf.length - 1;
    if (start > end || start >= buf.length) return new NextResponse(null, { status: 416, headers: { "Content-Range": `bytes */${buf.length}` } });
    return new NextResponse(new Uint8Array(buf.subarray(start, end + 1)), { status: 206, headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${buf.length}`, "Content-Length": String(end - start + 1) } });
  }
  return new NextResponse(new Uint8Array(buf), { headers: { ...headers, "Content-Length": String(buf.length) } });
}
