// Hash 路由：#/log?id=Q-0003。
// GitHub Pages 是靜態主機，沒有伺服器可以改寫網址；用 hash 就不會在重新整理時出現 404。

export interface Route {
  path: string;
  query: URLSearchParams;
}

export const HOME = '/overview';

export function currentRoute(): Route {
  const [path, query = ''] = (location.hash.replace(/^#/, '') || HOME).split('?');
  return { path: path || HOME, query: new URLSearchParams(query) };
}

export function href(path: string, query?: Record<string, string>): string {
  const text = query ? new URLSearchParams(query).toString() : '';
  return `#${path}${text ? `?${text}` : ''}`;
}
