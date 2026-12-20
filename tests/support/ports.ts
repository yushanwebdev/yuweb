export const PORTS = {
  personal: 4301,
  form: 4302,
  fixture: 4303,
  origin: 4304,
} as const;

export const HOST = "127.0.0.1";

export function url(port: number, path = "/"): string {
  return `http://${HOST}:${port}${path}`;
}
