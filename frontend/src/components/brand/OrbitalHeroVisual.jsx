import { useEffect, useRef } from 'react';
import { useTheme } from '../../lib/theme';

function rotatePoint(x, y, z, rx, ry, rz) {
  // Rotate around X
  const y1 = y * Math.cos(rx) - z * Math.sin(rx);
  const z1 = y * Math.sin(rx) + z * Math.cos(rx);
  // Rotate around Y
  const x2 = x * Math.cos(ry) + z1 * Math.sin(ry);
  const z2 = -x * Math.sin(ry) + z1 * Math.cos(ry);
  // Rotate around Z
  const x3 = x2 * Math.cos(rz) - y1 * Math.sin(rz);
  const y3 = x2 * Math.sin(rz) + y1 * Math.cos(rz);
  return { x: x3, y: y3, z: z2 };
}

function projectPoint(p, cx, cy, focal) {
  const scale = focal / (focal + p.z);
  return {
    x: cx + p.x * scale,
    y: cy + p.y * scale,
    scale,
    z: p.z,
  };
}

/**
 * Original 3D refractive orbital sculpture representing:
 * People -> Processes -> Intelligence -> Action
 * Built on high-DPI HTML5 Canvas with pointer parallax & prefers-reduced-motion support.
 */
export function OrbitalHeroVisual() {
  const canvasRef = useRef(null);
  const containerRef = useRef(null);
  const { theme } = useTheme();

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = 520;
    let height = 520;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      const rect = container.getBoundingClientRect();
      width = Math.max(300, Math.round(rect.width));
      height = Math.max(300, Math.round(rect.height));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
    };

    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    if (ro) ro.observe(container);

    let targetMouseX = 0;
    let targetMouseY = 0;
    let mouseX = 0;
    let mouseY = 0;

    const handlePointerMove = (e) => {
      if (reducedMotion) return;
      const rect = container.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
      targetMouseX = Math.max(-1, Math.min(1, nx));
      targetMouseY = Math.max(-1, Math.min(1, ny));
    };

    const handlePointerLeave = () => {
      targetMouseX = 0;
      targetMouseY = 0;
    };

    container.addEventListener('pointermove', handlePointerMove);
    container.addEventListener('pointerleave', handlePointerLeave);

    let rafId = 0;
    let startTime = performance.now();

    const rings = [
      { radius: 1.0, tiltX: 1.08, tiltY: 0.34, tiltZ: -0.35, speed: 0.22, width: 14, kind: 'primary' },
      { radius: 0.84, tiltX: -0.78, tiltY: 0.92, tiltZ: 0.42, speed: -0.17, width: 10, kind: 'glass' },
      { radius: 0.67, tiltX: 0.45, tiltY: -0.95, tiltZ: 0.72, speed: 0.28, width: 7, kind: 'inner' },
    ];

    const nodes = [
      { ringIdx: 0, angleOffset: 0.4, size: 13, label: 'People', type: 'glass' },
      { ringIdx: 1, angleOffset: 2.35, size: 11, label: 'Processes', type: 'glass' },
      { ringIdx: 2, angleOffset: 4.1, size: 10, label: 'Intelligence', type: 'violet' },
      { ringIdx: 0, angleOffset: 3.45, size: 15, label: 'Action', type: 'amber' },
    ];

    const renderFrame = (now) => {
      const elapsed = reducedMotion ? 0 : (now - startTime) * 0.001;
      mouseX += (targetMouseX - mouseX) * 0.06;
      mouseY += (targetMouseY - mouseY) * 0.06;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const cx = width * 0.5;
      const cy = height * 0.5;
      const baseR = Math.min(width, height) * 0.34;
      const focal = baseR * 4.4;
      const isDark = theme === 'dark';

      // Soft ambient backdrop aura
      const aura = ctx.createRadialGradient(cx + mouseX * 18, cy + mouseY * 18, baseR * 0.1, cx, cy, baseR * 1.48);
      if (isDark) {
        aura.addColorStop(0, 'rgba(147, 120, 238, 0.24)');
        aura.addColorStop(0.55, 'rgba(240, 194, 101, 0.08)');
        aura.addColorStop(1, 'rgba(11, 12, 24, 0)');
      } else {
        aura.addColorStop(0, 'rgba(118, 86, 216, 0.18)');
        aura.addColorStop(0.55, 'rgba(233, 227, 245, 0.48)');
        aura.addColorStop(1, 'rgba(246, 244, 248, 0)');
      }
      ctx.fillStyle = aura;
      ctx.fillRect(0, 0, width, height);

      const drawRingHalf = (ring, frontPass) => {
        const steps = 112;
        const r = baseR * ring.radius;
        const rx = ring.tiltX + mouseY * 0.22;
        const ry = ring.tiltY + mouseX * 0.28 + elapsed * ring.speed * 0.25;
        const rz = ring.tiltZ + elapsed * ring.speed * 0.12;

        const pts = [];
        for (let i = 0; i <= steps; i++) {
          const theta = (i / steps) * Math.PI * 2;
          const raw = { x: Math.cos(theta) * r, y: Math.sin(theta) * r, z: 0 };
          const rot = rotatePoint(raw.x, raw.y, raw.z, rx, ry, rz);
          pts.push(projectPoint(rot, cx, cy, focal));
        }

        for (let i = 0; i < steps; i++) {
          const a = pts[i];
          const b = pts[i + 1];
          const avgZ = (a.z + b.z) * 0.5;
          const isFront = avgZ < 0;
          if (isFront !== frontPass) continue;

          const depthAlpha = Math.max(0.18, Math.min(0.95, 0.58 - avgZ / (baseR * 2.4)));
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.lineCap = 'round';
          ctx.lineWidth = ring.width * ((a.scale + b.scale) * 0.5);

          if (ring.kind === 'primary') {
            ctx.strokeStyle = isDark
              ? `rgba(170, 152, 248, ${depthAlpha * 0.42})`
              : `rgba(255, 255, 255, ${depthAlpha * 0.78})`;
          } else if (ring.kind === 'glass') {
            ctx.strokeStyle = isDark
              ? `rgba(147, 120, 238, ${depthAlpha * 0.32})`
              : `rgba(223, 214, 245, ${depthAlpha * 0.85})`;
          } else {
            ctx.strokeStyle = isDark
              ? `rgba(240, 194, 101, ${depthAlpha * 0.26})`
              : `rgba(118, 86, 216, ${depthAlpha * 0.24})`;
          }
          ctx.stroke();

          // Crisp refractive specular edge line
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.lineWidth = 1.4;
          ctx.strokeStyle = isDark
            ? `rgba(255, 255, 255, ${depthAlpha * 0.35})`
            : `rgba(118, 86, 216, ${depthAlpha * 0.34})`;
          ctx.stroke();
        }
      };

      const getNodeProjected = (node) => {
        const ring = rings[node.ringIdx];
        const r = baseR * ring.radius;
        const theta = node.angleOffset + elapsed * ring.speed;
        const rx = ring.tiltX + mouseY * 0.22;
        const ry = ring.tiltY + mouseX * 0.28 + elapsed * ring.speed * 0.25;
        const rz = ring.tiltZ + elapsed * ring.speed * 0.12;
        const rot = rotatePoint(Math.cos(theta) * r, Math.sin(theta) * r, 0, rx, ry, rz);
        return { ...projectPoint(rot, cx, cy, focal), node };
      };

      const projectedNodes = nodes.map(getNodeProjected).sort((a, b) => b.z - a.z);

      // 1. Back halves of rings
      rings.forEach((ring) => drawRingHalf(ring, false));

      // 2. Back nodes (behind core sphere)
      projectedNodes
        .filter((n) => n.z >= 0)
        .forEach((p) => drawNode(ctx, p, isDark, elapsed));

      // 3. Central sculpted glass core sphere
      const coreR = baseR * 0.36;
      const coreX = cx + mouseX * 7;
      const coreY = cy + mouseY * 7;

      // Soft drop shadow beneath core
      const shadowGrad = ctx.createRadialGradient(
        coreX,
        coreY + coreR * 1.45,
        coreR * 0.15,
        coreX,
        coreY + coreR * 1.45,
        coreR * 1.65
      );
      shadowGrad.addColorStop(0, isDark ? 'rgba(0, 0, 0, 0.5)' : 'rgba(17, 19, 47, 0.14)');
      shadowGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = shadowGrad;
      ctx.beginPath();
      ctx.ellipse(coreX, coreY + coreR * 1.45, coreR * 1.35, coreR * 0.42, 0, 0, Math.PI * 2);
      ctx.fill();

      // Translucent glass sphere body
      const sphereGrad = ctx.createRadialGradient(
        coreX - coreR * 0.34,
        coreY - coreR * 0.36,
        coreR * 0.08,
        coreX,
        coreY,
        coreR
      );
      if (isDark) {
        sphereGrad.addColorStop(0, 'rgba(233, 227, 245, 0.92)');
        sphereGrad.addColorStop(0.32, 'rgba(147, 120, 238, 0.52)');
        sphereGrad.addColorStop(0.76, 'rgba(31, 28, 72, 0.88)');
        sphereGrad.addColorStop(1, 'rgba(19, 21, 42, 0.95)');
      } else {
        sphereGrad.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
        sphereGrad.addColorStop(0.38, 'rgba(233, 227, 245, 0.88)');
        sphereGrad.addColorStop(0.78, 'rgba(162, 140, 236, 0.52)');
        sphereGrad.addColorStop(1, 'rgba(118, 86, 216, 0.32)');
      }

      ctx.save();
      ctx.beginPath();
      ctx.arc(coreX, coreY, coreR, 0, Math.PI * 2);
      ctx.fillStyle = sphereGrad;
      ctx.fill();

      // Specular glass crescent highlight
      ctx.beginPath();
      ctx.ellipse(
        coreX - coreR * 0.28,
        coreY - coreR * 0.3,
        coreR * 0.42,
        coreR * 0.2,
        -0.65,
        0,
        Math.PI * 2
      );
      ctx.fillStyle = 'rgba(255, 255, 255, 0.58)';
      ctx.fill();

      // Inner orbital iris mark (symbolic core)
      ctx.beginPath();
      ctx.arc(coreX, coreY, coreR * 0.42, 0, Math.PI * 2);
      ctx.strokeStyle = isDark ? 'rgba(255, 255, 255, 0.35)' : 'rgba(17, 19, 47, 0.24)';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(coreX, coreY, coreR * 0.14, 0, Math.PI * 2);
      ctx.fillStyle = isDark ? '#F0C265' : '#11132F';
      ctx.fill();

      // Outer glass rim
      ctx.beginPath();
      ctx.arc(coreX, coreY, coreR, 0, Math.PI * 2);
      ctx.strokeStyle = isDark ? 'rgba(255, 255, 255, 0.26)' : 'rgba(255, 255, 255, 0.9)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();

      // 4. Front halves of rings
      rings.forEach((ring) => drawRingHalf(ring, true));

      // 5. Front nodes (in front of core sphere)
      projectedNodes
        .filter((n) => n.z < 0)
        .forEach((p) => drawNode(ctx, p, isDark, elapsed));

      if (!reducedMotion) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    const drawNode = (context, p, isDark, elapsed) => {
      const r = p.node.size * p.scale;
      context.save();

      if (p.node.type === 'amber') {
        const pulse = 1 + Math.sin(elapsed * 2.4) * 0.14;
        const glow = context.createRadialGradient(p.x, p.y, r * 0.2, p.x, p.y, r * 3.1 * pulse);
        glow.addColorStop(0, 'rgba(233, 184, 92, 0.72)');
        glow.addColorStop(0.45, 'rgba(118, 86, 216, 0.28)');
        glow.addColorStop(1, 'rgba(233, 184, 92, 0)');
        context.fillStyle = glow;
        context.beginPath();
        context.arc(p.x, p.y, r * 3.1 * pulse, 0, Math.PI * 2);
        context.fill();

        const orbGrad = context.createRadialGradient(p.x - r * 0.3, p.y - r * 0.3, 1, p.x, p.y, r);
        orbGrad.addColorStop(0, '#FFF5DF');
        orbGrad.addColorStop(0.45, '#E9B85C');
        orbGrad.addColorStop(1, '#B37310');
        context.fillStyle = orbGrad;
        context.beginPath();
        context.arc(p.x, p.y, r, 0, Math.PI * 2);
        context.fill();
      } else if (p.node.type === 'violet') {
        const glow = context.createRadialGradient(p.x, p.y, r * 0.2, p.x, p.y, r * 2.2);
        glow.addColorStop(0, 'rgba(118, 86, 216, 0.45)');
        glow.addColorStop(1, 'rgba(118, 86, 216, 0)');
        context.fillStyle = glow;
        context.beginPath();
        context.arc(p.x, p.y, r * 2.2, 0, Math.PI * 2);
        context.fill();

        const orbGrad = context.createRadialGradient(p.x - r * 0.3, p.y - r * 0.3, 1, p.x, p.y, r);
        orbGrad.addColorStop(0, '#DFD6FC');
        orbGrad.addColorStop(0.55, '#7656D8');
        orbGrad.addColorStop(1, '#3D268B');
        context.fillStyle = orbGrad;
        context.beginPath();
        context.arc(p.x, p.y, r, 0, Math.PI * 2);
        context.fill();
      } else {
        const glassGrad = context.createRadialGradient(p.x - r * 0.32, p.y - r * 0.32, 1, p.x, p.y, r);
        if (isDark) {
          glassGrad.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
          glassGrad.addColorStop(0.55, 'rgba(147, 120, 238, 0.42)');
          glassGrad.addColorStop(1, 'rgba(26, 29, 54, 0.9)');
        } else {
          glassGrad.addColorStop(0, 'rgba(255, 255, 255, 0.98)');
          glassGrad.addColorStop(0.65, 'rgba(233, 227, 245, 0.86)');
          glassGrad.addColorStop(1, 'rgba(118, 86, 216, 0.25)');
        }
        context.fillStyle = glassGrad;
        context.beginPath();
        context.arc(p.x, p.y, r, 0, Math.PI * 2);
        context.fill();

        context.strokeStyle = isDark ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.92)';
        context.lineWidth = 1.4;
        context.stroke();
      }

      context.restore();
    };

    if (reducedMotion) {
      renderFrame(performance.now());
    } else {
      rafId = requestAnimationFrame(renderFrame);
    }

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (ro) ro.disconnect();
      container.removeEventListener('pointermove', handlePointerMove);
      container.removeEventListener('pointerleave', handlePointerLeave);
    };
  }, [theme]);

  return (
    <div className="orbital-stage" ref={containerRef} aria-label="HumaveliOS connected workforce orbital visual">
      <canvas ref={canvasRef} className="orbital-canvas" />
      <div className="orbital-callout orbital-callout--top" aria-hidden="true">
        <span className="orbital-callout-dot orbital-callout-dot--violet" />
        <span>People &amp; Lifecycle</span>
      </div>
      <div className="orbital-callout orbital-callout--bottom" aria-hidden="true">
        <span className="orbital-callout-dot orbital-callout-dot--amber" />
        <span>Friction Signal · Next Move</span>
      </div>
    </div>
  );
}
