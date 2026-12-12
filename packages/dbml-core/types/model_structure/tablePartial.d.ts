import Element, { RawNote, Token, Color } from './element';
import Field from './field';
import Index from './indexes';
import Check from './check';
import DbState from './dbState';
import { NormalizedModel } from './database';

export interface RawTablePartial {
    name: string;
    note: RawNote;
    fields: Field[];
    indexes: Index[];
    checks?: any[];
    refs?: any[];
    token: Token;
    headerColor: Color;
    dbState: DbState;
}

declare class TablePartial extends Element {
    name: string;
    note: string;
    noteToken: Token;
    fields: Field[];
    indexes: Index[];
    checks: Check[];
    refs: any[];
    headerColor: Color;
    dbState: DbState;
    id: number;

    constructor({ name, note, fields, indexes, checks, refs, token, headerColor, dbState }: RawTablePartial);
    generateId(): void;
    export(): {
        name: string;
        note: string;
        headerColor: Color;
        fields: {
            name: string;
            type: any;
            unique: boolean;
            pk: boolean;
            not_null: boolean;
            note: string;
            dbdefault: any;
            increment: boolean;
            injectedPartialId: number | undefined,
        }[];
        indexes: {
            columns: {
                type: any;
                value: any;
            }[];
            name: string;
            type: any;
            unique: boolean;
            pk: string;
            note: string;
        }[];
    };
    shallowExport(): {
        name: string;
        note: string;
        headerColor: Color;
        fields: {
            name: string;
            type: any;
            unique: boolean;
            pk: boolean;
            not_null: boolean;
            note: string;
            dbdefault: any;
            increment: boolean;
            injectedPartialId: number | undefined,
        }[];
        indexes: {
            columns: {
                type: any;
                value: any;
            }[];
            name: string;
            type: any;
            unique: boolean;
            pk: string;
            note: string;
        }[];
    };
    normalize(model: NormalizedModel): void;
}

export interface NormalizedTablePartial {
    id: number;
    name: string;
    note: string;
    headerColor: Color;
    fieldIds: number[];
    indexIds: number[];
    checkIds: number[];
}

export interface NormalizedTablePartialIdMap {
    [id: number]: NormalizedTablePartial;
}

export default TablePartial;
