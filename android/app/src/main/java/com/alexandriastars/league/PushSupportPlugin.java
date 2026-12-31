package com.alexandriastars.league;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Registering for push without google-services.json crashes the app, so the page asks first. */
@CapacitorPlugin(name = "PushSupport")
public class PushSupportPlugin extends Plugin {
    @PluginMethod
    public void isAvailable(PluginCall call) {
        int id = getContext().getResources().getIdentifier("google_app_id", "string", getContext().getPackageName());
        call.resolve(new JSObject().put("available", id != 0));
    }
}
