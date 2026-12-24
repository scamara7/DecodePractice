// Turn a garment with a finger. Real geometry with the studio's own light baked in, drawn with plain WebGL 2.
// At 0 and 180 degrees it lines up with the product photos, so the photo can give way to it without a jump.
const VERT = `#version 300 es
in vec3 p; in vec3 n; in vec2 t; in vec4 x;
uniform vec2 turn; uniform vec4 fit; uniform float size, far;
out vec3 N, E; out vec2 uv; out vec2 lit; flat out int kind;
void main(){ vec3 q=(p-.5)*2.*size; q=vec3(q.x*turn.x-q.y*turn.y, q.x*turn.y+q.y*turn.x, q.z); N=vec3(n.x*turn.x-n.y*turn.y, n.x*turn.y+n.y*turn.x, n.z);
 float d=far+q.y; vec2 s=vec2(q.x*1.25,q.z)*5.5556/d; s=(s-fit.xy)*fit.z; E=vec3(-q.x,-far-q.y,-q.z); uv=t; lit=x.yz; kind=int(x.x*255.+.5);
 gl_Position=vec4(s,clamp((d-far)/size*.4,-.99,.99),1.); }`
const FRAG = `#version 300 es
precision highp float; in vec3 N, E; in vec2 uv; in vec2 lit; flat in int kind; uniform sampler2D cloth, light, name; uniform vec3 inside, cord, button, plain; uniform vec4 lined; uniform float back, sheen; out vec4 o;
float L(float v){ return pow(v,2.2)*2.2; }
void main(){ vec3 n=normalize(N), e=normalize(E); bool face=gl_FrontFacing, satin=kind==0&&uv.x>lined.x&&uv.x<lined.z&&uv.y>lined.y&&uv.y<lined.w; if(!face) n=-n; float c=max(dot(n,e),0.), D; vec3 a; vec2 u=vec2(clamp(uv.x,.002,.998)/3.,uv.y);
 if(kind==0){ a=satin?plain:texture(cloth,uv).rgb; D=mix(L(texture(light,u).r),L(texture(light,u+vec2(1./3.,0)).r),back); if(!face){ float I=L(texture(light,u+vec2(2./3.,0)).r), g=max(smoothstep(.12,.42,c),smoothstep(.06,.14,I)); a=mix(a,satin?texture(cloth,uv).rgb:inside,g); D=mix(D,I,g); } }
 else { D=mix(L(lit.x),L(lit.y),back); a=kind==1?(face?texture(cloth,uv).rgb:inside):kind==2?cord:kind==3?button:kind==4?vec3(.58,.60,.63):texture(name,uv).rgb; }
 float rim=pow(1.-c,3.); vec3 q=a*D+vec3(D*(.012+.10*rim)*sheen);
 if(kind==4){ float s=n.z*.5+.5; q=mix(vec3(.05),vec3(1.),smoothstep(.35,.75,s))*D*.8; } if(kind==3) q+=pow(max(dot(reflect(-e,n),normalize(vec3(-.6,-.7,.5))),0.),30.)*.5*D;
 float k=max(q.r,max(q.g,q.b)); if(k>.72) q*=(.72+.28*(1.-exp(-(k-.72)/.28)))/k;
 o=vec4(mix(q*12.92,1.055*pow(max(q,1e-5),vec3(1./2.4))-.055,step(.0031308,q)),1.); }`
const bytes = (s, T) => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return new T(u.buffer) }
const lin = h => [1, 3, 5].map(i => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4 })
const picture = async from => { const src = await from; return new Promise((ok, no) => { const i = new Image(); i.onload = () => (i.decode ? i.decode().then(() => ok(i), () => ok(i)) : ok(i)); i.onerror = () => no(new Error('picture ' + src)); i.src = src }) }
const rad = a => a * Math.PI / 180

export async function turn(canvas, { mesh, light, cloth, label, colors = [], hex, lined = [0, 0, 0, 0] }) {
  const g = canvas.getContext('webgl2', { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'low-power' }); if (!g) throw new Error('no webgl2')
  const [m, lamp, name] = await Promise.all([fetch(mesh).then(r => { if (!r.ok) throw new Error('mesh ' + r.status); return r.json() }), picture(light), label ? picture(label).catch(() => null) : null])
  const pos = bytes(m.pos, Uint16Array), tri = bytes(m.tri, Uint16Array), extra = new Uint8Array(m.points * 4), lit = m.lit ? bytes(m.lit, Uint8Array) : [], kind = m.kind ? bytes(m.kind, Uint8Array) : []
  for (let i = 0; i < kind.length; i++) { const o = (m.cloth + i) * 4; extra[o] = kind[i]; extra[o + 1] = lit[i * 2]; extra[o + 2] = lit[i * 2 + 1] }
  const sh = (t, s) => { const q = g.createShader(t); g.shaderSource(q, s); g.compileShader(q); return q }, pr = g.createProgram()
  g.attachShader(pr, sh(g.VERTEX_SHADER, VERT)); g.attachShader(pr, sh(g.FRAGMENT_SHADER, FRAG)); g.linkProgram(pr); if (!g.getProgramParameter(pr, g.LINK_STATUS)) throw new Error('shader ' + g.getProgramInfoLog(pr))
  g.useProgram(pr); g.enable(g.DEPTH_TEST); g.clearColor(0, 0, 0, 0)
  const U = n => g.getUniformLocation(pr, n), at = (name, data, size, type, norm) => { const l = g.getAttribLocation(pr, name), b = g.createBuffer(); g.bindBuffer(g.ARRAY_BUFFER, b); g.bufferData(g.ARRAY_BUFFER, data, g.STATIC_DRAW); if (l < 0) return; g.enableVertexAttribArray(l); g.vertexAttribPointer(l, size, type, norm, 0, 0) }
  at('p', pos, 3, g.UNSIGNED_SHORT, true); const nr = bytes(m.nrm, Int8Array), n4 = new Int8Array(m.points * 4); for (let i = 0; i < m.points; i++) for (let j = 0; j < 3; j++) n4[i * 4 + j] = nr[i * 3 + j]
  at('n', n4, 4, g.BYTE, true); at('t', bytes(m.tex, Uint16Array), 2, g.UNSIGNED_SHORT, true); at('x', extra, 4, g.UNSIGNED_BYTE, true)
  g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ELEMENT_ARRAY_BUFFER, tri, g.STATIC_DRAW)
  const aniso = g.getExtension('EXT_texture_filter_anisotropic'), tex = (unit, im, srgb) => { const t = g.createTexture(); g.activeTexture(g.TEXTURE0 + unit); g.bindTexture(g.TEXTURE_2D, t); g.texImage2D(g.TEXTURE_2D, 0, srgb ? g.SRGB8_ALPHA8 : g.RGBA8, g.RGBA, g.UNSIGNED_BYTE, im); g.generateMipmap(g.TEXTURE_2D); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE); if (aniso) g.texParameterf(g.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4); return t }
  tex(1, lamp, false); g.uniform1i(U('cloth'), 0); g.uniform1i(U('light'), 1); g.uniform1i(U('name'), 2); if (name) tex(2, name, true); const far = m.span * 100 / 36; g.uniform1f(U('size'), m.r); g.uniform1f(U('far'), far); g.uniform4f(U('lined'), ...lined)
  // the photos are trimmed to the garment and centred on the card: do the same at every 15 degrees and glide in between, so nothing is cut off on the way round
  const box = a => { const c = Math.cos(rad(a - m.az)), s = Math.sin(rad(a - m.az)); let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (let i = 0; i < pos.length; i += 3) { const x = (pos[i] / 65535 - .5) * 2 * m.r, y = (pos[i + 1] / 65535 - .5) * 2 * m.r, z = (pos[i + 2] / 65535 - .5) * 2 * m.r, d = far + x * s + y * c, u = (x * c - y * s) * 1.25 * 5.5556 / d, v = z * 5.5556 / d; if (u < x0) x0 = u; if (u > x1) x1 = u; if (v < y0) y0 = v; if (v > y1) y1 = v } return [(x0 + x1) / 2, (y0 + y1) / 2, Math.min(1.8 / (x1 - x0), 1.76 / (y1 - y0))] }
  const S = Array.from({ length: 24 }, (_, i) => box(i * 15)), A = S[0], B = S[12]
  let want = -1, raf = 0, speed = 0, last = null, job = null, worn = -1, skin = null, gone = false
  const me = {
    on: false, angle: 0,
    draw() {
      if (gone) return
      const h = Math.min(1500, Math.round(canvas.clientHeight * Math.min(devicePixelRatio || 1, 2.5)) || 1000), w = Math.round(h * .8); if (canvas.height !== h || canvas.width !== w) { canvas.width = w; canvas.height = h }
      const k = .5 - .5 * Math.cos(rad(me.angle)), a = rad(me.angle - m.az), j = ((me.angle / 15) % 24 + 24) % 24, lo = S[j | 0], hi = S[((j | 0) + 1) % 24], fit = lo.map((v, i) => v + (hi[i] - v) * (j % 1)); fit[2] = Math.min(fit[2], A[2] + (B[2] - A[2]) * k)   // seen from the side it is narrow: never bigger than from the front
      g.viewport(0, 0, w, h); g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT); g.uniform2f(U('turn'), Math.cos(a), Math.sin(a)); g.uniform4f(U('fit'), fit[0], fit[1], fit[2], 0); g.uniform1f(U('back'), k); g.drawElements(g.TRIANGLES, tri.length, g.UNSIGNED_SHORT, 0)
    },
    soon() { raf ||= requestAnimationFrame(() => { raf = 0; me.draw() }) },
    drag(a) { stop(); const t = performance.now(); if (last && t > last.t) speed = .6 * speed + .4 * (a - last.a) / (t - last.t); last = { a, t }; me.angle = a; me.soon() },
    fling() { if (last && performance.now() - last.t > 80) speed = 0; last = null; let t0 = performance.now(); const go = t => { const d = Math.min(40, t - t0); t0 = t; me.angle += speed * d; speed *= Math.exp(-d / 420); me.draw(); job = Math.abs(speed) > .004 ? requestAnimationFrame(go) : null }; if (Math.abs(speed) > .02 && !matchMedia('(prefers-reduced-motion: reduce)').matches) job = requestAnimationFrame(go) },
    to(target) { stop(); const a0 = me.angle, a1 = target + Math.round((a0 - target) / 360) * 360, T = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 260 + Math.abs(a1 - a0) * 3; return new Promise(ok => { const t0 = performance.now(); done = ok; const go = t => { const k = Math.min(1, (t - t0) / T), e = 1 - (1 - k) ** 3; me.angle = a0 + (a1 - a0) * e; me.draw(); if (k < 1) job = requestAnimationFrame(go); else { job = null; done = null; me.angle = target; ok(true) } }; job = requestAnimationFrame(go) }) },
    async wear(i) { want = i; if (i === worn) return me; const im = await picture(cloth(i)); if (gone || want !== i) return me; const old = skin; skin = tex(0, im, true); if (old) g.deleteTexture(old); worn = i; const [ins, cd, bt, sheen] = colors[i] || [], base = lin(hex[i]); g.uniform3fv(U('plain'), base); g.uniform3fv(U('inside'), ins ? lin(ins) : base.map(v => v * .9)); g.uniform3fv(U('cord'), cd ? lin(cd) : base); g.uniform3fv(U('button'), bt ? lin(bt) : base); g.uniform1f(U('sheen'), (sheen ?? .55) / .55); if (me.on) me.draw(); return me },
    end() { gone = true; stop(); cancelAnimationFrame(raf); g.getExtension('WEBGL_lose_context')?.loseContext() },
  }
  let done = null
  function stop() { if (job) cancelAnimationFrame(job); job = null; if (done) { const d = done; done = null; d(false) } }
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); gone = true; canvas.hidden = true; document.getElementById('shot')?.classList.remove('away'); me.on = false })
  const ro = new ResizeObserver(() => me.on && me.draw()); ro.observe(canvas); return me
}
