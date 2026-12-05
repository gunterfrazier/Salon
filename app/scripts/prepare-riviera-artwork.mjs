// Materialize only the approved storefront entries from the two committed ZIP packs.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../public/demo/shop/", import.meta.url));
const packs = ["Retro_Riviera_Production_Artwork-pack 1.zip", "Retro_Riviera_Production_Artwork-pack2.zip"];
const expected = {
  "swimwear/cherry-bomb.webp": "aff3ac13cf7629eb24c858fb649eb769c68c2f4e827798f497e3489db88084ee",
  "swimwear/sailor-sweetheart.webp": "a7a327d014f0cf0e249efb585ed349ce6e8b82063892f4297ca4ecac8d23437f",
  "swimwear/palm-springs-paradise.webp": "260731530babf163564994e8c9f1eaf6c43cc98a1f0542a85e2c60283a2e5ddf",
  "swimwear/pink-lemonade.webp": "c9fe2b025847c23bed2673ce69f12db86911e945831ad7666cb83f4eb2264472",
  "swimwear/midnight-riviera.webp": "9af3027b5bac52f91470418c55b6cb51929ba745540535500ded7527b159886f",
  "swimwear/sunshine-sweetheart.webp": "5b1d94b5726193976d7b799f825ae4bf0423b8e13f004af5155ec6465b0643f3",
  "resortwear/riviera-romance-sundress.webp": "a6040600663a4f473ab3018fcb91a9916cbc58f84b101b41db6011dc1d7de36d",
  "resortwear/boardwalk-shorts.webp": "a437adad9136c7fa1f8c9249a7930fbdf1326aeb0d223526a30d6565209fbd4b",
  "resortwear/sunset-sarong.webp": "7063fbb4aeb926aee4d91bf63bb3edc7519179dbf90debfc1b9ba34043d71028",
  "resortwear/convertible-capris.webp": "075a5d7f83c59d48884768e12e37418f0880095b92de68b02e83c3d1749b1653",
  "resortwear/paradise-matching-set.webp": "e487feea2cfb522ebc1832c6ec9b1eb14b7e61ce75b4942cd15297b6dea1a5db",
  "resortwear/poolside-social-club-shirt.webp": "1f6657be62ea77c4fc836a8342c5d668f27618790b1eb90bbd8d3c2e74b098cf",
  "graphic-apparel/salty-hair-riviera-vibes.webp": "1f8623357bc81f67b8612c272b72c77939f94f2aa11f8e2af62b1fc8e5cdeafd",
  "graphic-apparel/sandy-hair-salty-air-riviera-vibes.webp": "1fa84590198cedd074555cb720313aaec8f8066b6d59956edf82df8bba7b5dbf",
  "graphic-apparel/permanent-vacation.webp": "fa7d140c7b138e1b80791a233a86f8601efdc623fc9ce283a5cbaa8677c9ffd5",
  "graphic-apparel/sunkissed-and-unwindin.webp": "af3ddc745ee92dc8b3b59c3aa047771ce5fa86046be237684a3ba6291bb9658c",
  "graphic-apparel/riviera-state-of-mind.webp": "b90d705663d18309c337a7d23d816352108f6d4569b01b7000e7ee80f5105013",
  "accessories/poolside-cat-eye-sunglasses.webp": "2c0c114bbfe8000a149988e8c6178e2675f41f7b257bd6d1bec86e920e6e82bf",
  "accessories/hollywood-sun-hat.webp": "a5d28e48433f31b958d01281274ea863e5ce15091950b190dac2e9f8e46ceb21",
  "accessories/riviera-beach-towel.webp": "8d85ba2b2dfcca46b22ddbe1f5607336a1e696d6658b24bb85a8ba0f3f77bfa3",
  "accessories/boardwalk-sandals.webp": "4eb5d9b58d502761038d13dbf8736e4955887245a9d825b3826fae9306a6f93b",
  "accessories/riviera-beach-tote.webp": "2b72d4d1b58914f911aa712fc69b42f46a9538bd59fa25c19bf6edfe67ac5ae1",
  "accessories/convertible-hair-scarf.webp": "7bc3579f956f8629a1d3afcfb369c5e7fa90bf30df17a80f520f68c0eb34b31e",
  "accessories/poolside-vanity-bag.webp": "edbe17bb1cc998b7ce3d7fcad0d98c0d38ae85fe2be8b5eb10f078fb4489731d",
  "accessories/golden-coast-bracelet.webp": "b16b46bd5393b37b28a54af877d5e7d9aed5cd7582aa5ca60c1d4365165a0e70",
  "accessories/riviera-hair-accessories.webp": "ac4cda4a9b6aa583c47a0190e0df8bf668fb349ea0253118a8efabe76e749ea4",
  "accessories/blonde-bombshell-beach-tote.webp": "aa702d67e76a76c2ca1757d4dd147a73bea268020cb5d403187c20b70f85407a",
  "accessories/blonde-bombshell-beach-towel.webp": "fd78711b019379a0a38ccffdd3e102272868975304d00281685aff1a5d77e56b",
  "hairvana/riviera-moisture-shampoo.webp": "e22569c3fd9fa181b935c1c65ea3c8e3ed03aff9d934195d738cb85d4ba5660e",
  "hairvana/riviera-moisture-conditioner.webp": "1649f4d8411e0d012b50d5b0ec72701a0db8264dd216db5f44b8718e3910956a",
  "hairvana/golden-sun-shine-oil.webp": "eaddf61d6f6ab759a229e90391b51e08bc7a7b8586efb65c44bafb28c7bddbed",
  "hairvana/poolside-hair-refresh-mist.webp": "92b8f1ee4d1a7413afdff5d5bff9a33974610bc05d046bce12cb67ac7358c45c",
  "hairvana/after-sun-recovery-hair-mask.webp": "c5122e3bfdc829a0755630e49ffed5d024076f79b74042bb4710a273fe3ee004",
  "hairvana/beach-wave-texturizing-mist.webp": "014937317c9bd673378da5d5f29a67642a29dc4c1f2ceb72a02057b9b796c4b6",
  "hairvana/riviera-summer-travel-kit.webp": "de523537316c5ea0d983762928fd7777599935f54532740904331730e3c0329f",
  "gifts/the-perfect-beach-day.webp": "ee9d52df1ea6f0fbbcc3e1963c076408da45bc2e7e3c8e9a2e79aa5fde61b9d0",
  "gifts/riviera-weekend-escape.webp": "b2bb077f58928bce625c59acdb7b112279ec4bc3b6ca6e31e146dee7e84fadf8",
  "campaigns/swimwear-collection.webp": "bb0dc53f67003bd06df0146c030a61fc800b6980ade9be049ac881fd4e6fb35c",
  "campaigns/resortwear-collection.webp": "17156496544be1a2aa47cf45de4be7aa05a3b5ac572f85cf5d4956bd1135736a"
};
const lists = packs.map(pack => ({
  path: join(root, pack),
  entries: new Set(execFileSync("unzip", ["-Z1", join(root, pack)], { encoding: "utf8" }).split(/\r?\n/)),
}));
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
for (const [name, hash] of Object.entries(expected)) {
  const output = join(root, "retro-riviera", name);
  if (existsSync(output) && digest(readFileSync(output)) === hash) continue;
  const source = lists.find(pack => pack.entries.has(name));
  if (!source) throw Error("Missing Retro Riviera artwork: " + name);
  const bytes = execFileSync("unzip", ["-p", source.path, name], { maxBuffer: 8 * 1024 * 1024 });
  if (digest(bytes) !== hash) throw Error("Retro Riviera artwork checksum mismatch: " + name);
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, bytes);
}
console.log("Verified " + Object.keys(expected).length + " Retro Riviera storefront images.");
