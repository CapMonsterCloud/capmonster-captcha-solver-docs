const { readFileSync } = require('node:fs');
const { join } = require('node:path');

module.exports = function devRedirects({ siteDir, baseUrl }) {
  const name = 'dev-redirects';
  if (process.env.NODE_ENV !== 'development') return { name };

  // Mirror the exact-path 301 rules from Cloudflare Pages.
  const redirects = new Map();
  for (const line of readFileSync(join(siteDir, 'static/_redirects'), 'utf8').split(/\r?\n/)) {
    const [from, to, status] = line.trim().split(/\s+/);
    if (status === '301' && from.startsWith('/') && to.startsWith('/')) {
      redirects.set(from, to);
    }
  }

  return {
    name,
    contentLoaded({ actions }) {
      // Client-side navigation can skip the HTTP server entirely.
      actions.setGlobalData(Object.fromEntries(redirects));
      const paths = new Set([...redirects.keys()].map(path => path.replace(/\/$/, '')));
      for (const path of paths) {
        if (path.startsWith(baseUrl)) {
          actions.addRoute({ path, exact: true, component: require.resolve('./DevRedirect') });
        }
      }
    },
    configureWebpack() {
      return {
        devServer: {
          setupMiddlewares(middlewares) {
            middlewares.unshift((req, res, next) => {
              const [path] = req.url.split('?', 1);
              const target = redirects.get(path);
              if (!target) return next();

              res.writeHead(301, { Location: target + req.url.slice(path.length) });
              res.end();
            });
            // webpack-merge concatenates our return value with Docusaurus's mutated list.
            return [];
          },
        },
      };
    },
  };
};
