import { useId } from "react";

export type MetaballStudy = "flow" | "archive" | "echo" | "orbit";

const studies = {
  flow: [[126, 132, 66], [196, 139, 54], [245, 167, 46], [302, 193, 68], [335, 78, 17], [108, 237, 28]],
  archive: [[99, 190, 43], [149, 167, 65], [208, 126, 51], [274, 112, 60], [331, 141, 34], [319, 216, 20]],
  echo: [[112, 139, 57], [181, 158, 54], [240, 150, 30], [296, 152, 66], [219, 71, 23], [233, 227, 18]],
  orbit: [[115, 163, 44], [164, 118, 55], [222, 102, 48], [268, 144, 61], [307, 198, 37], [177, 223, 23]],
} satisfies Record<MetaballStudy, number[][]>;

/** Smooth fields add together at close range; the alpha threshold gives a crisp shared contour. */
export function OrganicMotif({
  study = "flow",
  size = 320,
  className,
}: {
  study?: MetaballStudy;
  size?: number;
  className?: string;
}) {
  const id = useId();
  const field = `${id}-field`;
  const finish = `${id}-finish`;
  const silhouette = `${id}-silhouette`;

  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 420 290"
      width={size}
      height={Math.round(size * 290 / 420)}
      style={{ display: "block", maxWidth: "100%", height: "auto" }}
      className={className}
    >
      <defs>
        <filter id={field} x="-25%" y="-45%" width="150%" height="190%" colorInterpolationFilters="sRGB">
          <feGaussianBlur stdDeviation="13" />
          <feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 21 -10" />
        </filter>
        <linearGradient id={finish} x1="0%" y1="0%" x2="100%" y2="95%">
          <stop stopColor="#f7f4ed" />
          <stop offset=".33" stopColor="#d0cdc4" />
          <stop offset=".55" stopColor="#60605e" />
          <stop offset=".71" stopColor="#999790" />
          <stop offset="1" stopColor="#252524" />
        </linearGradient>
        <mask id={silhouette} x="0" y="0" width="420" height="290" maskUnits="userSpaceOnUse" style={{ maskType: "alpha" }}>
          <g filter={`url(#${field})`} fill="white">
            {studies[study].map(([cx, cy, radius], index) => (
              <circle key={cx} cx={cx} cy={cy} r={radius} className={index === 2 ? "archive-metaball-drift" : undefined} />
            ))}
          </g>
        </mask>
      </defs>
      <g mask={`url(#${silhouette})`}>
        <rect width="420" height="290" fill={`url(#${finish})`} />
        <path d="M-20 204C105 89 169 111 225 142S313 177 440 38" stroke="#f8f5ed" strokeOpacity=".45" strokeWidth="1.5" fill="none" />
        <path d="M-20 213C105 98 167 120 223 151S315 188 440 49" stroke="#000" strokeOpacity=".35" strokeWidth="1.5" fill="none" />
      </g>
    </svg>
  );
}
