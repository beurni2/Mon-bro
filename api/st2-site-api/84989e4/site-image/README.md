# The site's image, built in the session (api/st2-site-api at 84989e4)

- `build.log`: `docker build` of `infra/site/Dockerfile` with its `.dockerignore`, run in the cloud session.
  The session's proxy needs its certificate inside the build (docs/LIMITATIONS.md), so the build used a
  copy of the Dockerfile with two lines added to the build stage; `dockerfile-session-diff.txt` shows
  exactly those two lines, the only difference from the committed file.
- Image: `sha256:dc42a71506b62530766994bf036eb6778c3582d7b7ed804f48d92a0c7542dc00`, 407 MB, built
  2026-12-11 20:04 UTC.
- Run with `MONBRO_API_URL=https://monbro-api-dev.fly.dev` and `SUPABASE_URL` set as in
  `infra/site/fly.toml`: Next.js 16.5.0 ready, `GET /` answered 200.
- Not evidence for `deploy-dev`, which builds the committed file on GitHub's runner after the merge.
