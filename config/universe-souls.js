/* Shared original Grand Element Soul renderer; time supplied by live website or recorded video. */
(function(g){'use strict';
function draw(g,cometImg,now){
    while(this.trail.length && now-this.trail[0][2] > (this.trailLife||2100)) this.trail.shift();
    const pts=this.trail, rr=this.r*this.depthScale;
    if(pts.length>1){
      g.save();g.globalCompositeOperation='lighter';g.lineCap='round';g.lineJoin='round';
      for(let i=1;i<pts.length;i++){
        const a=pts[i-1],b=pts[i],age=Math.max(0,1-(now-b[2])/(this.trailLife||2100)),q=i/Math.max(1,pts.length-1);
        if(age<=0)continue;
        const w=Math.max(.7,rr*(.22+.95*q));
        g.globalAlpha=age*(.10+.16*q);g.strokeStyle='rgba(92,190,255,.95)';g.shadowColor='rgba(85,185,255,.8)';g.shadowBlur=Math.min(10,rr*.65);g.lineWidth=w*2.8;
        g.beginPath();g.moveTo(a[0],a[1]);g.lineTo(b[0],b[1]);g.stroke();
        g.globalAlpha=age*(.22+.28*q);g.strokeStyle='rgba(220,247,255,.94)';g.shadowBlur=Math.min(5,rr*.3);g.lineWidth=Math.max(.45,w*.72);g.beginPath();g.moveTo(a[0],a[1]);g.lineTo(b[0],b[1]);g.stroke();
      }
      g.restore();
    }
    g.save();g.globalAlpha=this.depth==='far'?.46:(this.depth==='back'?.72:1);g.drawImage(cometImg,this.x-rr,this.y-rr,rr*2,rr*2);
    // Small highlight/shadow gives the emblem body a little volume without replacing it.
    const shade=g.createRadialGradient(this.x-rr*.28,this.y-rr*.28,0,this.x,this.y,rr*1.05);shade.addColorStop(0,'rgba(255,255,255,.20)');shade.addColorStop(.55,'rgba(120,200,255,.03)');shade.addColorStop(1,'rgba(0,15,35,.22)');g.fillStyle=shade;g.beginPath();g.arc(this.x,this.y,rr,0,Math.PI*2);g.fill();g.restore();
}
g.GEUniverseSouls=Object.freeze({draw});
})(window);
