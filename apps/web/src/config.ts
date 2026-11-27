// Where "Download for Mac" points. Set VITE_DOWNLOAD_URL at build time (see README.md); the default is the stable
// "latest" link of the public releases repo the release workflow publishes to.
export const DOWNLOAD_URL: string =
  import.meta.env.VITE_DOWNLOAD_URL || 'https://github.com/brandonzalcman/margin-releases/releases/latest/download/Margin-mac-arm64.dmg'
