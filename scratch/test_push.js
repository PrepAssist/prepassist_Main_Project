

async function sendPush() {
    const message = {
        to: 'ExponentPushToken[L4cV5xDUM_ey5olYI1S-ri]',
        sound: 'default',
        title: 'RAG Pipeline Sync',
        body: 'New AI insights found for your UPSC notes!',
        data: { screen: 'notes' },
    };

    const res = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: {
            'Accept': 'application/json',
            'Accept-encoding': 'gzip, deflate',
            'Content-Type': 'application/json',
        },
        body: JSON.stringify(message),
    });
    
    const response = await res.json();
    console.log("Expo Push API Response:", response);
}

sendPush();
