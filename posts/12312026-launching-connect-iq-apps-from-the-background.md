<!--post_metadata
{
    "title": "Launching Connect IQ apps from the background",
    "excerpt": "Getting around background limitations",
    "image": "ciq-autolaunch.webp",
    "date": [2026, 12, 31]
}
/post_metadata-->

**Table of Contents**
- [Introduction](#introduction)
- [There's more to this than it seems](#there-39-s-more-to-this-than-it-seems)
- [Launching an app whenever we want to](#launching-an-app-whenever-we-want-to)
- [Putting it all together](#putting-it-all-together)
- [Asking to be opened](#asking-to-be-opened)
- [Conclusion](#conclusion)

## Introduction

Garmin applications can publish complications that watch faces can receive. In fact, applications can publish any data they want, and there are many use cases for this.

A weather app might publish the current temperature, a smart home application could publish the state of the thermostat, or a hydration app could publish how many cups of water you've consumed.

But it gets better. Watch faces are allowed to launch the apps that publish the complications when the user long presses on the watch face, but they aren't allowed to detect taps, swipes, or button clicks.

But they are allowed to detect when you hold your finger on the watch face, and it's up to the watch face what to do with that information. The stated purpose of allowing the watch face to tell when you press and hold is to launch complications, but people have even used it to switch tabs on an interface before.

## There's more to this than it seems

So you're supposed to call `lang:monkeyc:lang;Complications.exitTo(complicationId)` when you want to open the corresponding app for a complication, and it's assumed that you'll call it from that background input delegate that only lets you detect long presses. But does the system actually care where you call it from?

It turns out that it doesn't. You can launch any complication from the main thread of the watch face, and it doesn't actually check if a long press has occured. But, as it is, it seems you can only launch apps while the screen is on, in callbacks like `onUpdate`. But I found another way, and that is by using another complications-related callback.

## Launching an app whenever we want to

If you register for complication updates, a callback will be called of your choice whenever there's an update. When the screen is on, that's about every second for system complications, or whenever a third party complication publishes an update.

When the screen turns off, however, the callback is still called, but now it's once every minute for system complications, and is still called immediately when another CIQ app updates one. This makes sense if you have the always on display enabled, but it doesn't make sense if the screen is completely off.

Now, there's one case when it isn't called at all, and that's when the user is at another app, or in an activity. Unfortunately, I haven't found a way to get around that.

## Putting it all together

Now we have a pretty good framework for building a system that allows any app to launch whenever it wants. Of course, there are ways to misuse this. A malicious watch face could launch every app on your system and make it hard to access anything, but, using this alone, it's not possible to completely block the user from using their device.

If the watch face was installed via the Connect IQ store, you could easily go to the app on your phone and uninstall the watch face. Otherwise, if the watch face was launching every app, you could find a system complication app and press the menu button and navigate to the settings and delete it from the device.

So, back to the implementation. In my watch face [RocketJumble](https://github.com/DubsterDev/RocketJumble), I have this function I call in initialize that finds all complication names starting with `AUTOLAUNCH_` and subscribes to them, along with another complication that will be updated by the system every minute. Otherwise, the complication update handler won't be called every minute.

```monkeyc
protected var complicationHeartRate;
protected var subscribedComplications = [];
function findAndSubscribeToComplications() {
    subscribedComplications = [];
    Complications.registerComplicationChangeCallback(self.method(:onComplicationChanged));

    var iter = Complications.getComplications();

    var currentComplication = iter.next();

    while (currentComplication != null) {
        if (currentComplication.longLabel != null && currentComplication.longLabel.substring(0, 11).equals("AUTOLAUNCH_")) {
            Complications.subscribeToUpdates(currentComplication.complicationId);
            subscribedComplications.add(currentComplication.complicationId);
        }
        currentComplication = iter.next();
    }

    complicationHeartRate = Complications.getComplication(
        new Id(Complications.COMPLICATION_TYPE_HEART_RATE)
    ).complicationId;

    Complications.subscribeToUpdates(complicationHeartRate);
}
```

The callback is a simple function that checks if the data is `now`, which launches to that complication's app immediately, `none`, which ignores it until next update, and anything else, which is converted to a number and is assumed to be a Unix timestamp in seconds.

If it is the time, or the time has passed, it launches the associated app. This makes it easy to tell the watch face that the app wants to be opened, and is possible to even ask to be opened in the future.

```monkeyc
protected var timestamps = {};

function onComplicationChanged(complicationId as Complications.Id) as Void {
    if (complicationId != complicationHeartRate) {
        var data = Complications.getComplication(complicationId);
        if (data.value != null && data.value.equals("now")) {
            Complications.exitTo(complicationId);
        } else if (data.value == null || data.value.equals("none")) {
            timestamps.remove(complicationId);
        } else {
            timestamps[complicationId] = data.value.toNumber();
        }
    }

    var currentTimestamp = Time.now().value();

    var complicationIds = timestamps.keys();
    for (var i = 0; i < complicationIds.size(); i++) {
        var timestamp = timestamps.get(complicationIds[i]);
        if (timestamp <= currentTimestamp) {
            timestamps.remove(complicationIds[i]);
            Complications.exitTo(complicationIds[i]);
        }
    }
}
```

Finally, in `lang:monkeyc:lang;onShow()`, I've added this snippet of code to ensure apps are launched right after the system closes it, to get around the 30-second limitation.

```monkeyc
for (var i = 0; i < subscribedComplications.size(); i++) {
    onComplicationChanged(subscribedComplications[i]);
}
```

## Asking to be opened

On the app side, it's pretty straightforward to register the complication. Just create a file, called `complications.xml`, for example, in your Monkey C project's `resource` directory, and put something like this in it:

```xml
<complications xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:noNamespaceSchemaLocation="https://developer.garmin.com/downloads/connect-iq/resources.xsd">
    <!-- The ID doesn't have to be 0 -->
    <complication id="0" access="public"
                  longLabel="@Strings.complicationName"
                  shortLabel="@Strings.complicationName"
                  icon="@Drawables.Complication">
        <faceIt defaultText="@Strings.complicationName" />
    </complication>
</complications>
```

In your strings.xml, make sure to define `complicationName` as something starting with `AUTOLAUNCH_`. Only the longLabel has to be named this, the shortLabel can be named something else.

Then, when you want to be launched, just set the complication to `now`, substituting the `0` with whatever ID you have for your complication.

The cool thing about asking for `now`, is that the watch face typically gets the complication update immediately and launches your app within instants of you setting that value.

```monkeyc
Complications.updateComplication(0, {
    :value => "now"
});
```

And if you want to be launched in the future, you can do something like this:

```monkeyc
Complications.updateComplication(0, {
    :value => Time.now().value() + 60
});
```

In that snippet, I'm asking to be launched one minute from now, or sixty seconds. Keep in mind that the watch face can call it at least a minute late, as it is only called once every minute.

Once the app is launched, you should probably set the complication to `none`, unless you want to keep the app open, as when an app is launched from a complication it closes after about 30 seconds.

For example, in `lang:monkeyc:lang;initialize()`:

```monkeyc
Complications.updateComplication(0, {
    :value => "none"
});
```

If you want the app to stay open, leave the complication set to `now` until the `lang:monkeyc:lang;onBack()` handler is called or right before you call `lang:monkeyc:lang;System.exit()`.

## Conclusion

This could be useful for so many things, such as alarm clock apps ([which have](https://forums.garmin.com/developer/connect-iq/f/discussion/565/developing-an-improved-alarm-clock) [never been](https://forums.garmin.com/developer/connect-iq/f/discussion/363545/feature-request-access-to-watchui-pushview-from-background/1744163) [possible before](https://forums.garmin.com/developer/connect-iq/f/discussion/387721/is-it-possible-to-unconditionally-wake-up-my-app-from-the-background-service)), or showing notifications to users on watches pre-API level 5.1.0.

So, there you have it. An easy way to launch apps from the background on your watch, if you have a watch face that supports it installed. I've only tested this on a Venu Sq 2, so your mileage may vary.

If you'd like to try it out, you can try my [AutoLaunch demo](https://github.com/DubsterDev/AutoLaunchDemoFace/releases/latest) watch face. It should work on every watch after API level 4.2.0. You can also check out [RocketJumble](https://github.com/DubsterDev/RocketJumble) if you want to see a fancier watch face.