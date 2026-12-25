/* Shared Grand Element universe orbit identities and geometry.
   Website and video use the same tilted, non-concentric paths. */
(function(g){
  'use strict';
  const ORDER=['Fire','Spirit','Soul','Love','Intergy','Sessions II','Sessions I','Live','Trio','Aether','Fundamental Groove'];

  /* Each album owns a different universe-sized ellipse. These are intentionally not
     concentric and they are not centered on the Blue Sun. */
  const ORBIT_BLUEPRINTS=[
    {cx:.47,cy:.47,rx:.43,ry:.20,deg:-16,dir: 1},
    {cx:.53,cy:.43,rx:.34,ry:.39,deg: 31,dir: 1},
    {cx:.45,cy:.55,rx:.46,ry:.27,deg:-47,dir:-1},
    {cx:.55,cy:.54,rx:.38,ry:.43,deg: 13,dir: 1},
    {cx:.50,cy:.49,rx:.29,ry:.46,deg: 66,dir:-1},
    {cx:.43,cy:.46,rx:.44,ry:.32,deg:-30,dir: 1},
    {cx:.57,cy:.48,rx:.35,ry:.24,deg: 44,dir:-1},
    {cx:.46,cy:.42,rx:.42,ry:.40,deg:-63,dir: 1},
    {cx:.54,cy:.57,rx:.39,ry:.35,deg: 24,dir: 1},
    // Aether retains its original tenth orbit.
    {cx:.49,cy:.51,rx:.40,ry:.33,deg:-29,dir:-1},
    // Fundamental Groove: the 2005 debut, and slowest orbit if selected.
    {cx:.51,cy:.50,rx:.37,ry:.30,deg:42,dir:1}
  ];
  const BASE_SECONDS=96, STEP_SECONDS=23;
  function fitEllipse(cx,cy,rx,ry,axis,r,width,height,edge){
    const ca=Math.cos(axis),sa=Math.sin(axis);
    const ampX=Math.sqrt(rx*rx*ca*ca+ry*ry*sa*sa)||1,ampY=Math.sqrt(rx*rx*sa*sa+ry*ry*ca*ca)||1;
    const availX=Math.max(16,Math.min(cx-edge-r,width-edge-r-cx)),availY=Math.max(16,Math.min(cy-edge-r,height-edge-r-cy));
    const fit=Math.max(.30,Math.min(1,availX/ampX,availY/ampY));
    return{rx:rx*fit,ry:ry*fit};
  }
  function point(st,a,boost=0){
    const w=Math.sin(a*2+st.wobblePhase)*(st.harmonic+boost);
    const lx=Math.cos(a)*st.rx*(1+w),ly=Math.sin(a)*st.ry*(1-w*.62),ca=Math.cos(st.axis),sa=Math.sin(st.axis);
    return{x:st.cx+lx*ca-ly*sa,y:st.cy+lx*sa+ly*ca};
  }
  g.GEUniverseOrbits=Object.freeze({order:Object.freeze(ORDER),blueprints:Object.freeze(ORBIT_BLUEPRINTS.map(Object.freeze)),BASE_SECONDS,STEP_SECONDS,fitEllipse,point});
})(window);
