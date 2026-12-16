/** The values come from the `.env.*` file of the Vite mode. */
function required(name: string, value: string | undefined): string {
  if (!value) throw new Error(`Missing environment variable: ${name}`);
  return value;
}

/** URL of the site, used by the `Navigator` for canonical links. */
export const domainRoot: string = required('VITE_DOMAIN_ROOT', import.meta.env.VITE_DOMAIN_ROOT);

/** Origin of the System Intelligence API (the `service` project). No trailing slash: endpoint paths start with one. */
export const apiRoot: string = required('VITE_SERVER_URL', import.meta.env.VITE_SERVER_URL);
