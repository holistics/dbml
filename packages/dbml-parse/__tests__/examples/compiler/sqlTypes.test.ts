import { describe, it, expect } from 'vitest';
import {
  isIntegerType,
  isFloatType,
  isNumericType,
} from '../../../src/core/global_modules/records/utils/data/sqlTypes';

describe('sqlTypes', () => {
  describe('isIntegerType', () => {
    it('should recognize standard integer types', () => {
      expect(isIntegerType('int')).toBe(true);
      expect(isIntegerType('integer')).toBe(true);
      expect(isIntegerType('smallint')).toBe(true);
      expect(isIntegerType('bigint')).toBe(true);
    });

    it('should recognize MySQL unsigned integer types', () => {
      expect(isIntegerType('int unsigned', 'mysql')).toBe(true);
      expect(isIntegerType('integer unsigned', 'mysql')).toBe(true);
      expect(isIntegerType('smallint unsigned', 'mysql')).toBe(true);
      expect(isIntegerType('bigint unsigned', 'mysql')).toBe(true);
      expect(isIntegerType('tinyint unsigned', 'mysql')).toBe(true);
      expect(isIntegerType('mediumint unsigned', 'mysql')).toBe(true);
    });

    it('should recognize MySQL-specific integer types', () => {
      expect(isIntegerType('tinyint', 'mysql')).toBe(true);
      expect(isIntegerType('mediumint', 'mysql')).toBe(true);
    });

    it('should recognize Postgres integer aliases', () => {
      expect(isIntegerType('int2', 'postgres')).toBe(true);
      expect(isIntegerType('int4', 'postgres')).toBe(true);
      expect(isIntegerType('int8', 'postgres')).toBe(true);
      expect(isIntegerType('serial', 'postgres')).toBe(true);
      expect(isIntegerType('bigserial', 'postgres')).toBe(true);
      expect(isIntegerType('smallserial', 'postgres')).toBe(true);
    });

    it('should recognize Oracle integer types', () => {
      expect(isIntegerType('binary_integer', 'oracle')).toBe(true);
      expect(isIntegerType('pls_integer', 'oracle')).toBe(true);
    });

    it('should recognize Snowflake integer types', () => {
      expect(isIntegerType('byteint', 'snowflake')).toBe(true);
    });

    it('should be case insensitive', () => {
      expect(isIntegerType('INT')).toBe(true);
      expect(isIntegerType('INT UNSIGNED')).toBe(true);
      expect(isIntegerType('BigInt')).toBe(true);
    });

    it('should normalize extra whitespace', () => {
      expect(isIntegerType('int   unsigned')).toBe(true);
      expect(isIntegerType('  int  unsigned  ')).toBe(true);
      expect(isIntegerType('bigint\tunsigned')).toBe(true);
    });
  });

  describe('isFloatType', () => {
    it('should recognize standard float types', () => {
      expect(isFloatType('decimal')).toBe(true);
      expect(isFloatType('numeric')).toBe(true);
      expect(isFloatType('float')).toBe(true);
      expect(isFloatType('real')).toBe(true);
    });

    it('should recognize MySQL float aliases and unsigned variants', () => {
      expect(isFloatType('double', 'mysql')).toBe(true);
      expect(isFloatType('double precision', 'mysql')).toBe(true);
      expect(isFloatType('dec', 'mysql')).toBe(true);
      expect(isFloatType('fixed', 'mysql')).toBe(true);
      expect(isFloatType('float unsigned', 'mysql')).toBe(true);
      expect(isFloatType('double unsigned', 'mysql')).toBe(true);
      expect(isFloatType('decimal unsigned', 'mysql')).toBe(true);
      expect(isFloatType('dec unsigned', 'mysql')).toBe(true);
      expect(isFloatType('fixed unsigned', 'mysql')).toBe(true);
      expect(isFloatType('double precision unsigned', 'mysql')).toBe(true);
    });

    it('should recognize Postgres float types', () => {
      expect(isFloatType('double precision', 'postgres')).toBe(true);
      expect(isFloatType('float4', 'postgres')).toBe(true);
      expect(isFloatType('float8', 'postgres')).toBe(true);
      expect(isFloatType('money', 'postgres')).toBe(true);
    });

    it('should recognize MSSQL money types', () => {
      expect(isFloatType('money', 'mssql')).toBe(true);
      expect(isFloatType('smallmoney', 'mssql')).toBe(true);
    });

    it('should recognize Oracle float types', () => {
      expect(isFloatType('binary_float', 'oracle')).toBe(true);
      expect(isFloatType('binary_double', 'oracle')).toBe(true);
      expect(isFloatType('number', 'oracle')).toBe(true);
    });

    it('should recognize Snowflake float types', () => {
      expect(isFloatType('float4', 'snowflake')).toBe(true);
      expect(isFloatType('float8', 'snowflake')).toBe(true);
      expect(isFloatType('double precision', 'snowflake')).toBe(true);
    });

    it('should normalize extra whitespace', () => {
      expect(isFloatType('double   precision')).toBe(true);
      expect(isFloatType('  float   unsigned  ')).toBe(true);
      expect(isFloatType('double\tprecision\tunsigned')).toBe(true);
    });
  });

  describe('isNumericType', () => {
    it('should match both integer and float types', () => {
      expect(isNumericType('int')).toBe(true);
      expect(isNumericType('decimal')).toBe(true);
      expect(isNumericType('int unsigned')).toBe(true);
      expect(isNumericType('float unsigned')).toBe(true);
    });

    it('should not match non-numeric types', () => {
      expect(isNumericType('varchar')).toBe(false);
      expect(isNumericType('text')).toBe(false);
      expect(isNumericType('boolean')).toBe(false);
      expect(isNumericType('timestamp')).toBe(false);
    });
  });
});
