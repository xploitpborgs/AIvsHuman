/** @type {import('next').NextConfig} */
const nextConfig = {
    reactStrictMode: true,
    images: {
        // use remotePatterns for hosts where you need path matching
        remotePatterns: [
            {
                protocol: "https",
                hostname: "placekitten.com",
                port: "",
                pathname: "/**",
            },
            {
                protocol: "https",
                hostname: "picsum.photos",
                port: "",
                pathname: "/**",
            },
        ],
    },
};

module.exports = nextConfig;
