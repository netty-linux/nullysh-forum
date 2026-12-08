export function ExploreBannerArt({ className }: { className: string }) {
  return (
    <svg className={className} viewBox="0 0 410 192" aria-hidden="true" focusable="false" data-explore-art>
      <path fill="var(--explore-sky)" d="M88 186c-11-22 18-37 27-59 12-29 7-55 42-68 24-10 49 0 75-12 32-14 48-44 95-44 34 0 55 12 83 4v185H88Z" />
      <path fill="var(--explore-distant)" d="m120 177 32-39 14-3 22-41 19 23 21-34 31 38 30-26 21 17 29-42 71 71v51H108Z" />
      <path fill="var(--explore-ice)" d="m175 120 13-26 19 23 21-34 16 20-15-8-6 16-14 16-17-12-7 10Zm146-20 18-30 35 35-31-18-9 14Z" opacity=".6" />
      {/* Three shelves align with the character's fingers and shoe soles. */}
      <path data-explore-cliff fill="var(--explore-stone)" d="M93 192l35-9 21-11 22-2 12-2h25l14-15 18-8 12-21 25-2 4-16-15-8 17-3 8-22-3-13 23-3 17-22 20-4 17-19 19-3 26 6v177Z" />
      <path fill="var(--explore-ice)" d="M93 192l35-9 21-11 22-2 12-2h25l14-15 18-8 12-21 25-2 4-16-15-8 17-3 8-22-3-13 23-3 17-22 20-4 17-19 19-3 26 6v13l-27-4-19 7-11 16-20 1-19 24-13 3-4 21-12 11 4 12-12 15-22 0-10 22-19 4-16 16-22-3-27 6-26 2Z" />
      <path fill="var(--explore-frost)" d="m221 191 37-21 18-27 20-9 23-32 24-17 17-25 27-12 23 4v15l-27 4-12 20-12 2-14 23-24 12-8 26-20 7-21 31Z" />
      <path d="m287 152 11-7 6-12m20-55 12-17 19-6m20 75 13-19 14-4m-182 69 15-6" stroke="var(--explore-ice)" strokeWidth="1.3" strokeLinecap="round" opacity=".58" fill="none" />
      <path data-explore-symbiosis fill="#17191c" d="M410 146c-10 3-12 12-19 14-5 2-8-1-11-4-5-5-12-4-14 2-2 5 2 8 6 12 4 5-2 8-6 7-6-1-12-4-17-2-5 3-4 8 0 10 3 2-2 6-10 7h71Z" />
      <path d="M399 153q-5 6-11 7m-19-2q4-3 8 1m-26 19q4-2 9 0" stroke="#788594" strokeWidth="1.05" strokeLinecap="round" opacity=".45" fill="none" />
      <image href="/images/brusha/figure-explore-climb.svg" x="145" y="20" width="171" height="153" />
      <path d="m173 172 31-1m44-45 25-3m20-62 16-3" stroke="var(--explore-ice)" strokeWidth="1.35" strokeLinecap="round" opacity=".82" />
    </svg>
  );
}
