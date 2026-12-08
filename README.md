# blog

Source for <https://joshzcold.github.io/blog/>, built with [Astro](https://astro.build).

```sh
npm install
npm run dev      # http://localhost:4321/blog/
npm run build    # static site in dist/
```

Posts live in `src/content/posts/*.md` with `title`, `date`, `description`, and `tags` front matter.
Pushing to `main` deploys through `.github/workflows/deploy.yml`.
