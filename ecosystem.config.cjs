module.exports = {
  apps: [
    {
      // One process serves both the API and the built UI.
      name: "pivotbox",
      cwd: "/var/www/pivotbox/backend",
      script: "uv",
      args: "run uvicorn app.main:app --host 0.0.0.0 --port 8000",
      env: {
        DATABASE_URL: "sqlite:///./data/pivotbox.db",
      },
    },
  ],
};
