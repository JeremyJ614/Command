# Jay's WX Command Suite: working agreement

Read `BUILD_STATUS.md` first. Private, single-user weather graphics studio. Next.js 16 (read `node_modules/next/dist/docs/` before using an API).

1. Mobile first (412x915): zero console errors, no horizontal overflow.
2. Secrets are server-only env vars. This repo is public: never commit a key, token or the PIN.
3. No placeholders, mock data or dead buttons. Unbuilt pages say which phase builds them.
4. Free limits are a build rule: static pages, data fetched by the phone, rendering on the phone or off Vercel. No runtime cache writes, no polling through Vercel, no cron on Vercel. Note any new dependency, stored file or job in BUILD_STATUS.md.
5. RLS on every table.
6. No end cards on any video or graphic, not even as an option.
7. Sizes: 1080x1350 (Facebook feed, main) and 1080x1920 (Stories and Reels). Cards and boards never cover map data.
8. Headers Bree Serif, other text Wittgenstein (app chrome). Branding on graphics matches the Weather Center (logo and website strip, bottom right).
9. Only videos and posters are videos. Anything the owner's outline lists as a page is just a page: a still picture, no playback, no video button (owner, 2026-12-31). In the outline "(Video)" and "(poster)" mark the moving ones.
10. Never change the Weather or Jay repositories from this work.

Ship: commit, push to the session branch and `main`, then deploy (see BUILD_STATUS.md).
