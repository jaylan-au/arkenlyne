import { describe, expect, it } from "vitest";
import { createDefaultDrawingTools } from "./tool-registry";

describe("createDefaultDrawingTools", () => {
    it("registers the built-in tool IDs in library order", () => {
        expect(createDefaultDrawingTools().map(tool => tool.id)).toEqual([
            "TTRANSLATED", "TTRANSLATE", "TROTATE", "TTRANSLATEANDROTATE", "TREFLECT",
            "TPA", "TPAC", "TTAP", "TPMP", "TPDXY", "TPAAD", "TPTAE", "TPDAL", "TPFOL",
            "TPB", "TPAADFL", "TPIXY", "TPIOL", "TPAI", "TPLAI",
            "TLSEG", "TACRA", "TA3P", "TCB", "TCR", "TOPL", "TABPWH", "TAWP", "TFBL", "TSMP"
        ]);
    });

    it("assigns every built-in tool a positive version number", () => {
        expect(createDefaultDrawingTools().every(tool => Number.isInteger(tool.version) && tool.version > 0)).toBe(true);
    });

    it("versions the line tool's polyline output separately from its original line output", () => {
        expect(createDefaultDrawingTools().find(tool => tool.id === "TLSEG")?.version).toBe(2);
    });

    it("defaults the offset polyline tool to zero offset", () => {
        const tool = createDefaultDrawingTools().find(candidate => candidate.id === "TOPL");
        expect(tool?.getToolParameters().find(parameter => parameter.id === "Offset")?.defaultValue).toBe(0);
    });
});
