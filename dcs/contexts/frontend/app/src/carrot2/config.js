export const dcsServiceUrl = () =>
  new URL(import.meta.env.REACT_APP_DCS_SERVICE_URL, window.location);
