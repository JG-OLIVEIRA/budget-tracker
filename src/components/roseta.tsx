"use client";

import { useMemo } from "react";

/**
 * Roseta de guilhoché, como no fundo de uma cédula. Calculada no cliente para
 * não pesar o payload do servidor. A semente (o mês) muda o número de pétalas:
 * cada mês "imprime" uma nota um pouco diferente.
 */
export function Roseta({ seed, className }: { seed: number; className?: string }) {
  const paths = useMemo(() => build(seed), [seed]);
  return (
    <svg viewBox="-1000 -1000 2000 2000" className={className} aria-hidden focusable="false">
      {paths.map((d, i) => (
        <path
          key={i}
          d={d}
          pathLength={1}
          fill="none"
          stroke="currentColor"
          strokeWidth={0.6}
          vectorEffect="non-scaling-stroke"
        />
      ))}
    </svg>
  );
}

function build(seed: number): string[] {
  const lobes = 18 + (seed % 6) * 2; // 18..28 ondas na faixa externa
  const petals = [7, 11, 13, 8, 10, 14][seed % 6]; // hipotrocoide interna
  const out: string[] = [];

  // Miolo: a mesma hipotrocoide girada várias vezes forma a malha.
  const copies = 6;
  for (let c = 0; c < copies; c++) {
    const R = petals;
    const r = 3;
    const d = 0.86;
    const rot = (c / copies) * ((Math.PI * 2) / petals);
    const steps = petals * 60;
    const k = (R - r) / r;
    const max = R - r + d * r;
    const cos = Math.cos(rot);
    const sin = Math.sin(rot);
    const pts: string[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * Math.PI * 2 * r; // fecha após r voltas: mdc(R, 3) = 1
      const x = (R - r) * Math.cos(t) + d * r * Math.cos(k * t);
      const y = (R - r) * Math.sin(t) - d * r * Math.sin(k * t);
      pts.push(fmt(((x * cos - y * sin) / max) * 560, ((x * sin + y * cos) / max) * 560));
    }
    out.push(`M${pts.join("L")}Z`);
  }

  // Faixa externa: ondas entrelaçadas com fase deslocada.
  const strands = 7;
  for (let j = 0; j < strands; j++) {
    const phase = (j / strands) * Math.PI * 2;
    const steps = lobes * 24;
    const pts: string[] = [];
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const r = 790 + 120 * Math.sin(lobes * a + phase) + 40 * Math.sin(3 * a + phase / 2);
      pts.push(fmt(r * Math.cos(a), r * Math.sin(a)));
    }
    out.push(`M${pts.join("L")}Z`);
  }
  return out;
}

function fmt(x: number, y: number) {
  return `${Math.round(x)} ${Math.round(y)}`;
}
