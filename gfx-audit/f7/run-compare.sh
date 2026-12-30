#!/bin/bash
cd /home/user/StormBlade
c() { echo "### $1 vs $2"; node gfx-audit/f7/compare-f7.mjs gfx-audit/f7/$1.json gfx-audit/f7/$2.json | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const o=JSON.parse(s);console.log("  inputGate:",o.inputGate,"|",o.inputGateDetail.slice(0,160));console.log("  firstInputDiff:",JSON.stringify(o.firstInputDiff));console.log("  firstSimDivergence:",JSON.stringify(o.firstSimDivergence));console.log("  checkpoints:",JSON.stringify(o.checkpointsLen),"chests:",JSON.stringify(o.chests));})'; }
c t1-base-A t1-base-B
c t2-interp-A t2-interp-B
c t3-base t3-interp
c t4-base-rev t4-interp-rev
c t3-base t4-base-rev
c t3-interp t4-interp-rev
c t1-base-A t5-base-1281
c t1-base-A t5b-base-midresize
c t1-base-A t6-base-alter100
echo COMPARE-DONE
