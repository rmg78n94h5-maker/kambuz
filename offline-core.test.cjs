const assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs");
(async()=>{
const jobs=new Map();let seq=0;const set=(fn,ms)=>{jobs.set(++seq,{fn,ms});return seq},clear=id=>jobs.delete(id);
const m={exports:{}};vm.runInNewContext(fs.readFileSync(require.resolve("./offline-core.js"),"utf8"),{module:m,setTimeout:set,clearTimeout:clear,AbortController});
let n=0,ready=true;const s=m.exports.scheduler(async()=>{n++;return n>1},()=>ready);
s.schedule();s.schedule();assert.equal(jobs.size,1);
async function tick(){const [id,j]=[...jobs][0];jobs.delete(id);await j.fn()}
await tick();assert.equal(n,1);assert.equal([...jobs.values()][0].ms,4000);
await tick();assert.equal(n,2);assert.equal(jobs.size,0);
s.schedule();ready=false;await tick();assert.equal(n,2);s.schedule();s.cancel();assert.equal(jobs.size,0);
const p=m.exports.deadlineFetch((_,init)=>new Promise((res,rej)=>init.signal.addEventListener("abort",()=>rej(Error("aborted")))),12000)("test");
assert.equal([...jobs.values()][0].ms,12000);await tick();await assert.rejects(p,/aborted/);
console.log("Offline scheduling, cancellation, backoff and request timeout passed");
})().catch(e=>{console.error(e);process.exitCode=1});
