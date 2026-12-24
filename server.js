const express = require("express");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;
const root = __dirname;

app.use(express.static(root));

app.get("*", (_req, res) => {
  res.sendFile(path.join(root, "index.html"));
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`PRO японский Mini App listening on port ${PORT}`);
});