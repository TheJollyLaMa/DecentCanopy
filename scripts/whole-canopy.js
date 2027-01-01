(function (root) {
  'use strict';
  const turn = 2 * Math.PI;
  const layers = {
    creator: ['⬡', 'Creators'], project: ['●', 'Projects'], edition: ['◎', 'Supporter editions'],
    repository: ['◆', 'Repositories'], contract: ['◉', 'Base contracts'], fund: ['◇', 'Funds']
  };
  const angleOf = p => (Math.atan2(p.y,p.x) + turn) % turn;
  const compare = (a,b) => a.id.localeCompare(b.id);
  const polar = (angle,radius) => ({x:Math.cos(angle)*radius, y:Math.sin(angle)*radius});
  function project(matches, associations, hidden) {
    const nodes=matches.filter(n=>!hidden.has(n.kind));
    const ids=new Set(nodes.map(n=>n.id));
    return {nodes,edges:associations.filter(e=>ids.has(e.source) && ids.has(e.target))};
  }
  function mean(points) {
    return points.reduce((p,q)=>({x:p.x+q.x/points.length, y:p.y+q.y/points.length}),{x:0,y:0});
  }

  // W8W-inspired angular spacing & safe-radius fit, not image copies. As on
  // Radar, seed the existing weighted solver with the full, unfiltered graph.
  function mandala(entities, edges, aspect, solve, height=520) {
    const sorted = [...entities].sort(compare);
    const creators = sorted.filter(n=>n.kind==='creator');
    const groups = new Map(creators.map(c=>[c.id,[]]));
    const parents = new Map(sorted.map(n=>[n.id,new Set()]));
    const kinds = new Map(sorted.map(n=>[n.id,n.kind]));
    for (const {source,target,type} of edges) {
      if (!parents.has(source) || !parents.has(target)) continue;
      if (['creator-associated','associated-project','fund-steward'].includes(type)) {
        if (groups.has(source)) parents.get(target).add(source);
        if (groups.has(target)) parents.get(source).add(target);
      }
      if (['repository-link','contract-link','repo-contract'].includes(type)) {
        if (kinds.get(source)==='project' || type==='repo-contract') parents.get(target).add(source);
        if (kinds.get(target)==='project') parents.get(source).add(target);
      }
    }

    const center = [], shared = [], resources = [];
    for (const n of sorted) {
      if (groups.has(n.id)) continue;
      if (['repository','contract'].includes(n.kind)) { resources.push(n); continue; }
      const ids = [...parents.get(n.id)].sort();
      if (ids.length > 1) shared.push(n);
      else if (ids.length) groups.get(ids[0]).push(n);
      else center.push(n);
    }
    const unit = new Map();
    // Unsigned catalog entries are a separate inner garden, not a steward's
    // projects. Each successive ring has proportionally more capacity.
    const core = creators.length ? .29 : .73;
    const rings = Math.ceil(Math.sqrt(center.length/6));
    for (let row=1, first=0; first<center.length; row++) {
      const count = Math.round(center.length*row*row/(rings*rings))-first;
      for (let i=0;i<count;i++) unit.set(center[first+i].id,polar(turn*(i+.5*(row%2))/count,core*row/rings));
      first+=count;
    }

    const weights = creators.map(c=>5+Math.sqrt(groups.get(c.id).length));
    const total = weights.reduce((a,b)=>a+b,0);
    let start = -Math.PI/2;
    const sectors = creators.map((creator,i)=>{
      const span = turn*weights[i]/total, group = groups.get(creator.id);
      const p=polar(start+span/2,.55);
      unit.set(creator.id,{x:p.x*1.12,y:p.y});
      start+=span;
      return {start:start-span, span, group};
    });
    const ry=Math.max(1,(height-36)/2), rx=ry*aspect;
    const projected = p => ({x:p.x*rx,y:p.y*ry});
    const reserved=creators.flatMap(c=>{
      const {x,y}=projected(unit.get(c.id));
      return [box(x,y,56,27),box(x,y-27,Math.min(105,(c.name?.length || 10)*7.5+10),19),box(x,y+35,65,36)];
    });
    for (const {start,span,group} of sectors) {
      const rows = Math.max(1,Math.ceil(Math.sqrt(group.length/(9*span))));
      const capacity = Math.ceil(group.length/rows);
      group.forEach((n,j)=>{
        const row = Math.floor(j/capacity), count = Math.min(capacity,group.length-row*capacity);
        const fraction = ((j%capacity)+.5)/count;
        const radius = .77-.13*row/rows;
        // Slide along this arc, not into another creator's sector, to
        // clear its name, avatar, edition control and earlier projects.
        let seed = polar(start+span*fraction,radius);
        for (let step=0;step<48;step++) {
          const t=fraction+Math.ceil(step/2)*(step%2 ? 1 : -1)/28;
          if (t<.02 || t>.98) continue;
          const p=polar(start+span*t,radius), {x,y}=projected(p);
          const b=box(x,y,15,15);
          if (!reserved.some(o=>intersects(o,b))) { seed=p; reserved.push(b); break; }
        }
        unit.set(n.id,seed);
      });
    }
    const anchors = n => [...parents.get(n.id)].sort().map(id=>unit.get(id)).filter(Boolean);
    for (const n of shared) unit.set(n.id,mean(anchors(n)));

    // Spread dense fans over outer lanes in angular order. A repository
    // shared by several projects has one angle, not one copy per project.
    for (const kind of ['repository','contract']) {
      const lane = resources.filter(n=>n.kind===kind);
      const angles = new Map(lane.map((n,i)=>{
        const points = anchors(n);
        return [n.id,points.length ? angleOf(mean(points)) : turn*i/lane.length];
      }));
      lane.sort((a,b)=>angles.get(a.id)-angles.get(b.id) || compare(a,b));
      const spread=Math.min(.85,(lane.length-1)/55);
      lane.forEach((n,i)=>{
        const angle = (1-spread)*angles.get(n.id)+spread*turn*(i+.5)/lane.length;
        unit.set(n.id,polar(angle,kind==='repository' ? .87 : 1));
      });
    }
    const radius = Math.max(360, Math.sqrt(sorted.length)*55, creators.length*76);
    const seeds = new Map([...unit].map(([id,p])=>[id,{x:p.x*radius*aspect,y:p.y*radius}]));
    const solved = solve(sorted, edges, seeds);
    // A heavily referenced umbrella must not pull every sector into the hub.
    // Retain the solver's local separation but bound long-range displacement.
    for (const [id,p] of solved) {
      const seed=seeds.get(id), dx=p.x-seed.x, dy=p.y-seed.y;
      const scale=Math.min(.45,14/Math.hypot(dx,dy));
      p.x=seed.x+dx*scale; p.y=seed.y+dy*scale;
    }
    return solved;
  }

  function intersects(a,b) {
    return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  }
  function box(x,y,w,h) { return {left:x-w/2,top:y-h/2,right:x+w/2,bottom:y+h/2}; }

  // Prefer names above and buttons below. Try sideways and diagonal
  // placements too, including when a user pans up against an edge.
  function place({x,y,radius}, w,h, width,height, occupied, above) {
    const d=above ? -1 : 1, dx=radius+w/2+5, dy=radius+h/2+5;
    for (const [u,v] of [[0,d],[.2,d],[-.2,d],[0,-d],[1,0],[-1,0],[.65,d],[-.65,d],[.65,-d],[-.65,-d],[0,2*d],[0,-2*d]]) {
      const cx=Math.round(Math.max(w/2+4,Math.min(width-w/2-4,x+u*dx)));
      const cy=Math.round(y+v*dy);
      const b=box(cx,cy,w+3,h+3);
      if (b.left<1 || b.right>width-1 || b.top<1 || b.bottom>height-1 || occupied.some(o=>intersects(b,o))) continue;
      occupied.push(b);
      return {x:cx,y:cy};
    }
    return null;
  }
  const api = {layers,project,mandala,box,intersects,place};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CanopyWhole = api;
}(typeof globalThis !== 'undefined' ? globalThis : this));
