export type Scene = { narration: string; audio?: string; frames: number } & (
  | { type: "title"; heading: string; subtitle?: string }
  | { type: "steps"; heading?: string; lines: { text: string; note?: string }[] }
  | { type: "bullets"; heading: string; items: string[] }
  | { type: "graph"; heading?: string; fn: string; xMin: number; xMax: number; caption?: string }
  | { type: "flow"; heading?: string; nodes: string[] }
  | { type: "answer"; heading?: string; text: string }
  | { type: "code"; heading?: string; code: string }
);

export type Spec = { title: string; fps: number; scenes: Scene[] };
