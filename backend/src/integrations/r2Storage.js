const fs = require('fs');
const path = require('path');
const { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } = require('@aws-sdk/client-s3');
const { getSignedUrl } = require('@aws-sdk/s3-request-presigner');
const config = require('../config/env');

let s3 = null;
function getS3() {
  if (!s3 && config.storage.provider === 's3' && config.storage.endpoint && config.storage.accessKey) {
    s3 = new S3Client({
      region: config.storage.region || 'auto',
      endpoint: config.storage.endpoint,
      credentials: {
        accessKeyId: config.storage.accessKey,
        secretAccessKey: config.storage.secretKey
      }
    });
  }
  return s3;
}

async function putObject(key, buffer, contentType = 'application/octet-stream') {
  const client = getS3();
  if (client) {
    await client.send(new PutObjectCommand({
      Bucket: config.storage.bucket,
      Key: key,
      Body: buffer,
      ContentType: contentType
    }));
    return { provider: 'r2', key };
  }
  const dest = path.join(config.storage.localDir, key);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, buffer);
  return { provider: 'local', key };
}

async function getPresignedDownloadUrl(key, expiresIn = 3600) {
  const client = getS3();
  if (client) {
    return getSignedUrl(client, new GetObjectCommand({ Bucket: config.storage.bucket, Key: key }), { expiresIn });
  }
  return `${config.appBaseUrl}/api/v1/storage/local/${encodeURIComponent(key)}`;
}

async function getPresignedUploadUrl(key, contentType = 'application/octet-stream', expiresIn = 3600) {
  const client = getS3();
  if (client) {
    return getSignedUrl(client, new PutObjectCommand({ Bucket: config.storage.bucket, Key: key, ContentType: contentType }), { expiresIn });
  }
  return `${config.appBaseUrl}/api/v1/storage/local-put/${encodeURIComponent(key)}`;
}

async function deleteObject(key) {
  const client = getS3();
  if (client) {
    await client.send(new DeleteObjectCommand({ Bucket: config.storage.bucket, Key: key }));
    return true;
  }
  const dest = path.join(config.storage.localDir, key);
  if (fs.existsSync(dest)) fs.unlinkSync(dest);
  return true;
}

module.exports = { putObject, getPresignedDownloadUrl, getPresignedUploadUrl, deleteObject };
