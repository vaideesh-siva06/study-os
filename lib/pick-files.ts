/** Collecting files from a file picker or a drag-and-drop, including whole folders. */
export type Picked = { file: File; folder: string }; // folder = directory path within the dropped folder ("" at top level)

const JUNK = /^(\.|thumbs\.db$|desktop\.ini$)/i; // .DS_Store, hidden files, Windows metadata
const keep = (name: string) => !JUNK.test(name);

const dirOf = (path: string) => path.split("/").slice(0, -1).join("/");

/** From an <input type="file"> (works for both normal and webkitdirectory pickers). */
export function fromFileList(list: FileList): Picked[] {
  return Array.from(list)
    .filter((f) => keep(f.name))
    .map((file) => ({ file, folder: dirOf(file.webkitRelativePath || "") }));
}

const readAll = (reader: FileSystemDirectoryReader) =>
  new Promise<FileSystemEntry[]>((resolve, reject) => {
    const all: FileSystemEntry[] = [];
    // readEntries returns results in batches; keep calling until it returns an empty batch.
    const next = () =>
      reader.readEntries((batch) => {
        if (!batch.length) return resolve(all);
        all.push(...batch);
        next();
      }, reject);
    next();
  });

async function walk(entry: FileSystemEntry, out: Picked[]) {
  if (!keep(entry.name)) return;
  if (entry.isFile) {
    const file = await new Promise<File>((res, rej) => (entry as FileSystemFileEntry).file(res, rej));
    out.push({ file, folder: dirOf(entry.fullPath.replace(/^\//, "")) });
  } else if (entry.isDirectory) {
    for (const child of await readAll((entry as FileSystemDirectoryEntry).createReader())) await walk(child, out);
  }
}

/** From a drop event. Folders are walked recursively. Must be called synchronously inside the drop handler. */
export function fromDrop(dt: DataTransfer): Promise<Picked[]> {
  // The items list is only valid during the event, so grab the entries before any await.
  const entries = Array.from(dt.items ?? [])
    .filter((i) => i.kind === "file")
    .map((i) => i.webkitGetAsEntry?.() ?? null);
  const plain = Array.from(dt.files);

  if (!entries.length || entries.some((e) => !e)) {
    return Promise.resolve(plain.filter((f) => keep(f.name)).map((file) => ({ file, folder: "" })));
  }
  return (async () => {
    const out: Picked[] = [];
    for (const e of entries) await walk(e!, out);
    return out;
  })();
}
