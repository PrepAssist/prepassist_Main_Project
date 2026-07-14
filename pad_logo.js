const sharp = require("sharp");
sharp("public/logo.jpeg")
  .resize(600, 600, { fit: 'contain', background: { r: 255, g: 255, b: 255, alpha: 0 } })
  .extend({
    top: 212, bottom: 212, left: 212, right: 212,
    background: { r: 255, g: 255, b: 255, alpha: 0 }
  })
  .toFile("../Mobile_App/icon_padded.png")
  .then(() => console.log("Done"))
  .catch(console.error);
