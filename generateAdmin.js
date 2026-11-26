const bcrypt = require("bcrypt");

async function generate() {
    const password = process.env.ADMIN_PASSWORD;
    if (!password || password.length < 12) throw new Error("Set ADMIN_PASSWORD to a unique passphrase of at least 12 characters");

    const hash = await bcrypt.hash(password, 10);

    console.log(hash);
}

generate();