
const BASE = import.meta.env.BASE_URL || '/';

export class Takashima {
    constructor() {
        this.indexMap = null; // "111111" -> "1"
        this.cache = {}; // hexId -> hexData
    }

    async init() {
        try {
            // Load only the lightweight index map
            const response = await fetch(`${BASE}data/takashima_index.json`);
            if (!response.ok) throw new Error("Failed to load Takashima index");
            this.indexMap = await response.json();
            console.log("Takashima index loaded.");
        } catch (e) {
            console.error(e);
        }
    }

    /**
     * Fetch the full hexagram record (卦辞/总注/六爻全文) for a binary code.
     * @param {string} binaryCode - The 6-bit binary string.
     * @returns {Promise<object|null>} hexagram data, or null when unavailable.
     */
    async getHexagram(binaryCode) {
        if (!this.indexMap) return null;

        const hexId = this.indexMap[binaryCode];
        if (!hexId) return null;

        if (this.cache[hexId]) return this.cache[hexId];

        try {
            const res = await fetch(`${BASE}data/takashima/${hexId}.json`);
            if (!res.ok) throw new Error(`Failed to load Hexagram ${hexId}`);
            const hex = await res.json();
            this.cache[hexId] = hex;
            return hex;
        } catch (e) {
            console.error(e);
            return null;
        }
    }
}
