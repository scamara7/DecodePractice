// fewer triangles, same shape.  node simplify.mjs <file.json> : reads {v,n,a (base64 float32), w:[weights], f (base64 uint32), target} and writes back {keep, f}
import { MeshoptSimplifier as M, MeshoptEncoder as E } from 'meshoptimizer'
import fs from 'node:fs'
await Promise.all([M.ready, E.ready])
const file = process.argv[2], q = JSON.parse(fs.readFileSync(file, 'utf8')), b = (s, T) => { const x = Buffer.from(s, 'base64'); return new T(x.buffer.slice(x.byteOffset, x.byteOffset + x.length)) }
const v = b(q.v, Float32Array), a = b(q.a, Float32Array), f = b(q.f, Uint32Array), k = q.w.length
const [g, err] = M.simplifyWithAttributes(f, v, 3, a, k, q.w, null, q.target * 3, 0.02, [])
const [map, n] = E.reorderMesh(g, true, true), keep = new Uint32Array(n)            // g is rewritten in place for the graphics card's cache
map.forEach((to, from) => { if (to !== 0xffffffff) keep[to] = from })
fs.writeFileSync(file, JSON.stringify({ keep: Buffer.from(keep.buffer).toString('base64'), f: Buffer.from(g.buffer, g.byteOffset, g.byteLength).toString('base64'), err }))
