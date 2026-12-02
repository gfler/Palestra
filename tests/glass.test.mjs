import test from 'node:test';
import assert from 'node:assert/strict';
import { isSlow } from '../glass.js';

test('isSlow: 60 fps non è lento', () => assert.equal(isSlow(Array(40).fill(16.7)), false));
test('isSlow: 30 fps costanti è lento', () => assert.equal(isSlow(Array(40).fill(33)), true));
test('isSlow: pochi campioni non bastano', () => assert.equal(isSlow(Array(5).fill(80)), false));
test('isSlow: le pause con l\'app in secondo piano non contano', () => assert.equal(isSlow([...Array(30).fill(16.7), 5000, 7000]), false));
