(function () {
  "use strict";
  // Rosto derivado de Infinite, 3D Head Scan, Lee Perry-Smith / triplegangers.com, CC BY 3.0.
  const atlas = new Image();
  JarvisVisuais.registrar({
    id: "globo", nome: "Globo", descricao: "Esfera de micropontos", paleta: "petroleo", hud: false,
    criar: function () {
      let seed = 73129, mix = 0;
      function random() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
      const pts = [];
      const face = document.createElement("canvas"); face.width = face.height = 400; const fx = face.getContext("2d");
      for (let i = 0; i < 6000; i++) {
        const y = random() * 2 - 1, a = random() * Math.PI * 2;
        const ring = Math.sqrt(1 - y * y), radius = 0.78 + 0.22 * Math.cbrt(random());
        pts.push({x: ring * Math.cos(a) * radius, y: y * radius, z: ring * Math.sin(a) * radius, s: random(), phase: random() * 6.28});
      }
      return {
        desenhar: function (ctx, q) {
          const t = q.t || 0, level = Math.max(0, Math.min(1, q.nivel || 0));
          const r = Math.max(1, Math.min(q.w, q.h) * 0.37);
          const ready = atlas.complete && atlas.naturalWidth === 10000;
        const target = 0;
          mix += (target - mix) * Math.min(1, Math.max(0.001, q.dt || 0.016) * 3);
          const angle = t * 0.28, c = Math.cos(angle), s = Math.sin(angle);
        const breath = 1 + (q.estado === "listening" ? 0.25 * Math.sqrt(Math.min(1, Math.max(0, level - 0.01) * 3)) : 0);
          const offline = q.estado === "offline";
          ctx.save();
          ctx.translate(q.x + q.w / 2, q.y + q.h / 2);
          if (mix < 0.995) {
            const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 1.25);
            g.addColorStop(0, offline ? "rgba(150,70,40,0.08)" : "rgba(0,100,160,0.09)");
            g.addColorStop(1, "rgba(0,0,0,0)");
            ctx.globalAlpha = 1 - mix;
            ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r * 1.25, 0, Math.PI * 2); ctx.fill();
            for (const p of pts) {
              const x = p.x * c + p.z * s, z = p.z * c - p.x * s;
              const wave = 1 + (0.012 + level * 0.025) * Math.sin(p.y * 8 - z * 3 - t * 3 + p.phase);
              const depth = (z + 1) / 2;
              const light = Math.max(0, Math.min(1, 0.5 - 0.3 * x - 0.25 * p.y + 0.2 * depth));
              ctx.globalAlpha = (1 - mix) * Math.min(1, (0.24 + 0.38 * depth + 0.30 * light) * (0.85 + 0.15 * Math.sin(t * 2 + p.phase)));
              ctx.fillStyle = offline ? "#f29068" : (p.s > 0.82 ? "#a4f2ff" : p.s > 0.35 ? "#28bde0" : "#08749b");
              const size = Math.max(1, r * (0.005 + 0.003 * depth));
              ctx.fillRect(x * r * wave * breath, p.y * r * wave * breath, size, size);
            }
          }
          if (ready && mix > 0.005) {
            const turn = -60 * (1 - mix) + 15 * Math.sin(t * 0.45) * mix;
            const frame = Math.max(0, Math.min(24, Math.round((turn + 60) / 5)));
            const side = r * 2.42 * (1 + level * 0.025);
            ctx.globalAlpha = mix * (0.9 + level * 0.1);
            fx.clearRect(0, 0, 400, 400);
            fx.drawImage(atlas, frame*400, 0, 400, 400, 0, 0, 400, 400);
            const mx = 200 + 147*Math.sin(turn*Math.PI/180);
            const jaw = mix * (1 + 2*level) * (0.5 + 0.5*Math.sin(t*10));
            fx.save(); fx.beginPath(); fx.ellipse(mx, 303, 32, 19, 0, 0, Math.PI*2); fx.clip();
            fx.clearRect(mx-34, 283, 68, 40);
      const k = atlas.naturalHeight / 400; fx.drawImage(atlas, (frame*400+mx-34)*k, 283*k, 68*k, 20*k, mx-34, 283, 68, 20);
            fx.drawImage(atlas, (frame*400+mx-34)*k, 303*k, 68*k, 20*k, mx-34, 303+jaw, 68, 20-jaw);
            fx.restore();
            ctx.drawImage(face, -side/2, -side/2, side, side);
          }
          ctx.restore();
        }
      };
    }
  });
})();
