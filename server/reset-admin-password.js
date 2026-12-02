
import bcrypt from "bcryptjs";
import readline from "node:readline/promises";

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

const password = await rl.question("Enter your new admin password: ");

if (password.length < 10) {
  console.log("Password must be at least 10 characters.");
  rl.close();
  process.exit(1);
}

const hash = await bcrypt.hash(password, 12);

console.log("\nYour new password hash:\n");
console.log(hash);

rl.close();
