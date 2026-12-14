/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ['imapflow', 'mailparser', 'nodemailer'],
  eslint: { ignoreDuringBuilds: true },
  webpack: (config, { isServer, webpack }) => {
    if (!isServer) {
      // browser builds of pptxgenjs reference node built-ins it never uses in the browser
      config.plugins.push(
        new webpack.NormalModuleReplacementPlugin(/^node:/, (resource) => {
          resource.request = resource.request.replace(/^node:/, '');
        })
      );
      config.resolve.fallback = { ...(config.resolve.fallback || {}), fs: false, https: false, http: false, os: false, path: false, url: false, zlib: false, stream: false, crypto: false };
    }
    return config;
  },
};
export default nextConfig;
