// Fichier généré — NE PAS MODIFIER.
export interface SchemaError { instancePath: string; message?: string; keyword: string }
export interface ValidateFn { (data: unknown): boolean; errors?: SchemaError[] | null }
export declare const validateCommand: ValidateFn;
export declare const validateReply: ValidateFn;
export declare const validateEvent: ValidateFn;
