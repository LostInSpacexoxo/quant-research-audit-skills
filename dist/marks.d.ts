import type { Instrument } from './types.js';
export declare function publicMark(instrument: Instrument): Promise<{
    price: number;
    source: string;
}>;
