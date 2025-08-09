function validFile(userId, file) {
    if (!file) throw new Error('No file uploaded');

    const allowedTypes = [
        'image/jpeg',
        'image/png',
        'image/gif',
        'application/pdf',
        'video/mp4',

        // Word
        'application/msword', // .doc
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document', // .docx

        // PowerPoint
        'application/vnd.ms-powerpoint', // .ppt
        'application/vnd.openxmlformats-officedocument.presentationml.presentation', // .pptx

        // Text
        'text/plain' // .txt
    ];

    if (!allowedTypes.includes(file.mimetype)) throw new Error('Invalid file type');

    // Generate unique file key
    return `uploads/${userId}/${Date.now()}-${file.filename}`;
}

async function uploadMultipleFiles(userId, files) {
    const uploadResults = [];

    const s3Client = require('../utils/s3Client');

    const { Upload } = require('@aws-sdk/lib-storage');

    // Process files sequentially using for-await
    for await (const file of files) {
        try {
            const fileKey = validFile(userId, file);

            const upload = new Upload({
                client: s3Client,
                params: {
                    Bucket: process.env.S3_BUCKET,
                    Key: fileKey,
                    Body: file.file, // Stream directly
                    ContentType: file.mimetype,
                },
            });

            //   // Progress handler with correct scope
            // upload.on('httpUploadProgress', (progress) => {
            //     uploadedBytes = progress.loaded;
            //     console.log(`${file.filename}: ${uploadedBytes} bytes uploaded`);
            // });

            const result = await upload.done();

            uploadResults.push({
                filename: file.filename,
                key: fileKey,
                url: result.Location,
                // size: progress.loaded,
                status: 'success'
            });
        } catch (fileError) {
            // console.log(fileError)
            uploadResults.push({
                filename: file.filename,
                error: fileError.message,
                status: 'failed'
            });
        }
    }
    return uploadResults;
}

function verifyFileOwnerShip(userId, fileKey) {
    const id = fileKey.split('/')[1];
    if (id !== userId) throw new Error('Cannot delete files of other user');
}

module.exports = { validFile, uploadMultipleFiles, verifyFileOwnerShip }