import { GRADE_HEX, gradeBand } from "@/components/grade";
import { getMarket } from "@/lib/rater/blend";

/** An embeddable SVG badge with the market's current grade. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { market: m } = await getMarket(id.replace(/\.svg$/, "")).catch(() => ({ market: null }));
  const grade = m?.grade ?? "NR";
  const tone = m ? GRADE_HEX[gradeBand(m.grade)] : "#8f9194";
  const w = 92 + grade.length * 11;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="28" viewBox="0 0 ${w} 28" role="img" aria-label="Mercury grade ${grade}">
<rect width="${w}" height="28" rx="14" fill="#15181a" stroke="#2e3135"/>
<rect x="3" y="3" width="22" height="22" rx="7" fill="#2973ff"/>
<path d="M9 19V9l5 5 5-5v10" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
<text x="32" y="18.5" font-family="Inter,Helvetica,Arial,sans-serif" font-size="12" fill="#b7b9bb">Mercury</text>
<circle cx="${84}" cy="14" r="3.5" fill="${tone}"/>
<text x="${92}" y="18.5" font-family="Inter,Helvetica,Arial,sans-serif" font-size="13" font-weight="600" fill="#fafafa">${grade}</text>
</svg>`;
  return new Response(svg, { headers: { "content-type": "image/svg+xml", "cache-control": "public, max-age=600, s-maxage=600" } });
}
