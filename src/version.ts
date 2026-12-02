import packageJson from "../package.json" with { type: "json" };

/** The version of this moarch-web, stamped into every manifest it writes. */
export const MOARCH_WEB_VERSION: string = packageJson.version;
