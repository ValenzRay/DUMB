(function(){
  if(window.FREEBUFF_B2_FLICKER_READY)return;
  /* FB-002: main corridor fixtures get shorter quiet gaps and a slightly deeper brief dim. Ward timing is unchanged. */
  for(let i=0;i<unstableFixtures.length;i++){
    const p=unstableFixtures[i];if(p.room===ward)continue;
    p.start=-100;p.loss=0;p.quant=0;
    p.duration=.95+p.R()*.7;
    p.next=breachClock+1.0+p.R()*4.2;
  }
  advanceUnstable=function(t){
    let changed=false;
    for(let i=0;i<unstableFixtures.length;i++){
      const p=unstableFixtures[i];
      if(t>=p.next){p.start=p.next;p.duration=p.room===ward?.80+p.R()*.75:.95+p.R()*.70;p.next=p.start+p.duration+(p.room===ward?.9+p.R()*3.2:2.2+p.R()*4.0);}
      const u=(t-p.start)/p.duration,loss=u>=0&&u<1?(p.room===ward?.96:(.80+.10*Math.sin(p.index*2.1)))*Math.sin(Math.PI*u)**(p.room===ward?.65:1.3):0;
      const q=Math.round(loss*6);if(q!==p.quant){p.quant=q;p.loss=q/6;if(Math.hypot(px*CELL-p.x,pz*CELL-p.z)<16)changed=true;}
    }
    return changed;
  };
  window.FREEBUFF_B2_FLICKER_READY=true;
})();
