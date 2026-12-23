// Chargé par scripts/e2e-server.sh (tests seulement). Node ferme une connexion inactive au bout de 5 s ; si le client de test
// la réutilise à cet instant, il reçoit ECONNRESET sans que la requête ait atteint l'application. `next dev` n'a pas d'option pour ce délai.
const http = require("node:http");
const create = http.createServer;
http.createServer = (...args) => {
  const server = create(...args);
  server.keepAliveTimeout = 120_000;
  server.headersTimeout = 125_000;
  return server;
};
