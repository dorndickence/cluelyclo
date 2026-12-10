module.exports = {
  apps: [
    {
      name: 'cluelyclo-server',
      cwd: './apps/server',
      script: 'dist/index.js',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      max_memory_restart: '350M',
      env: {
        NODE_ENV: 'production',
        HOST: '0.0.0.0',
        PORT: '4000',
      },
    },
  ],
};
