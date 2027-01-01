// Which circle is picked (5b5): only the mark on the picked small cover differs, per letter
const W={A:['White ring with a gap'],B:['Picked one in full colour','The others step back'],C:['Picked one larger','The others smaller'],D:['One frame round both'],E:['A tick on its corner']}[V];
// (the labels point at a dot beside the cover: a yellow box round it would hide the ring it is about; side by side only the web has them, the phone is too narrow there)
const dot=(f,i,css,w)=>{const e=$(`.stage [data-pick="${mod(i,L().length)}"]`,f.el),z=10/f.k;e.insertAdjacentHTML('beforeend',`<i class="dot" style="width:${z}px;height:${z}px;${css}" data-diff="${w}"></i>`)};
const HOOK={song:4,mark:()=>V,after:(f)=>{$$('.it',f.el).forEach((e)=>e.replaceChildren(e.firstChild));if(st.now||f.ph&&st.view==='both'&&innerWidth>=700)return;dot(f,st.cur,f.ph?'left:-22px;top:42%':'left:-34px;top:12%',W[0]);if(W[1]&&!hub)dot(f,st.pos+(f.ph?2:-2),f.ph?'left:42%;bottom:-16px':'left:-20px;top:42%',W[1])}};
