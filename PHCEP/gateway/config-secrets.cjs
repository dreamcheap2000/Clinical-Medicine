'use strict';

function validSecret(value, minimumLength = 1) {
  return typeof value === 'string' &&
    value.length >= minimumLength &&
    Buffer.byteLength(value, 'utf8') >= minimumLength &&
    !/\s/.test(value) &&
    !/REPLACE/i.test(value);
}

function distinctSecret(value, ...others) {
  return validSecret(value) && !others.filter(item => typeof item === 'string').includes(value);
}

module.exports = { validSecret, distinctSecret };
