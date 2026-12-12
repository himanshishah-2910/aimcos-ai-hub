/** @type {import('next').NextConfig} */
const nextConfig = {
  serverExternalPackages: ['imapflow', 'mailparser', 'nodemailer'],
  eslint: { ignoreDuringBuilds: true },
};
export default nextConfig;
