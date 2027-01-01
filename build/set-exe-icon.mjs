// Gives the Windows program its name and icon. node build/set-exe-icon.mjs in.exe out.exe
import { readFileSync, writeFileSync } from "node:fs";
import * as ResEdit from "resedit";
const [, , input, output] = process.argv;
const exe = ResEdit.NtExecutable.from(readFileSync(input), { ignoreCert: true });
const res = ResEdit.NtExecutableResource.from(exe);
const icons = ResEdit.Data.IconFile.from(readFileSync(new URL("./icon.ico", import.meta.url)));
const [group] = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, group.id, group.lang, icons.icons.map((i) => i.data));
const [version] = ResEdit.Resource.VersionInfo.fromEntries(res.entries);
version.setStringValues({ lang: 1033, codepage: 1200 }, { ProductName: "Crossair Macronomicon", FileDescription: "Crossair Macronomicon", CompanyName: "", LegalCopyright: "", OriginalFilename: "Crossair Macronomicon.exe", InternalName: "Crossair Macronomicon" });
version.outputToResourceEntries(res.entries);
res.outputResource(exe);
writeFileSync(output, Buffer.from(exe.generate()));
