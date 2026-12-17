const baseConfig = require('./app.json').expo;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

module.exports = () => {
  const projectId = process.env.EXPO_PUBLIC_EAS_PROJECT_ID?.trim();
  const googleServicesFile = process.env.GOOGLE_SERVICES_JSON?.trim();

  if (projectId && !UUID_PATTERN.test(projectId)) {
    throw new Error('EXPO_PUBLIC_EAS_PROJECT_ID debe ser el UUID real generado al vincular el proyecto con EAS.');
  }

  if (process.env.EAS_BUILD_PROFILE === 'development' && !projectId) {
    throw new Error('El build development requiere EXPO_PUBLIC_EAS_PROJECT_ID. Ejecuta eas init y configura el UUID real antes de construir.');
  }

  return {
    ...baseConfig,
    android: {
      ...baseConfig.android,
      ...(googleServicesFile ? { googleServicesFile } : {}),
    },
    ...(projectId
      ? {
          extra: {
            ...(baseConfig.extra ?? {}),
            eas: { projectId },
          },
        }
      : {}),
  };
};
