import { SystemMessage, HumanMessage } from "@langchain/core/messages";
import { ChatOllama } from "@langchain/ollama";
const probs = [
 "Evaluate the integral of x*e^(2x) dx from 0 to 1. (expected (e^2+1)/4 = 2.0973)",
 "A 3.0 kg block is pulled across a rough horizontal floor by a 25 N force directed 30 degrees above the horizontal. The coefficient of kinetic friction is 0.20. Find the block's acceleration. (expected 6.09 m/s^2)",
];
for (const [model, think] of [["gemma4:12b", true], ["gemma4:12b", false], ["qwen3:8b", true]] as const) {
  for (const p of probs) {
    const t0=Date.now();
    const m = new ChatOllama({ model, think, temperature: 0.2, numCtx: 8192 });
    const out = await m.invoke([new SystemMessage("Solve the problem. Show concise steps, then give the final answer as \\boxed{...} on the last line, with units if any."), new HumanMessage(p.replace(/\(expected.*$/,""))]);
    const c = typeof out.content==="string"?out.content:"";
    console.log(model,"think="+think,Date.now()-t0,"ms | boxed:",(c.match(/\\boxed\{([^\n]*)\}/)?.[1]??"NONE").slice(0,60));
  }
}
