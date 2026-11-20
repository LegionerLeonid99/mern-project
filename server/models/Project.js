
 // server/models/Project.js
 // The Project model: describes what a project looks like in MongoDB.

 const mongoose = require('mongoose');

 const projectSchema = new mongoose.Schema(
   {
     name: { type: String, required: true, trim: true, minlength: 2, maxlength: 60 },
     description: { type: String, trim: true, maxlength: 280, default: '' },

     // Archived projects are hidden from the list but not deleted.
     archived: { type: Boolean, default: false },

     // Position in the list (0 is the top). Changed by dragging or by the Up / Down buttons.
     order: { type: Number, default: 0 },

     // The people in the project. The creator is saved as the "owner".
     members: [
       {
         name: { type: String, required: true },
         email: { type: String, required: true, trim: true, lowercase: true },

         // ADDED: Links members to users and assigned Kanban tasks.
         userId: { type: String, default: null },

         // ADDED: Optional details for the Member Profile page.
         username: { type: String, trim: true, default: '' },
         joinedAt: { type: Date, default: Date.now },
         lastActivityAt: { type: Date, default: null },

         // UPDATED: Keep existing roles and support additional project roles.
         role: {
           type: String,
           enum: [
             'owner',
             'member',
             'developer',
             'observer',
             'designer',
             'senior developer',
             'junior developer',
             'ui designer',
             'tester',
             'project manager',
           ],
           default: 'member',
         },
         _id: false,
       },
     ],

     // Emails that have been invited but have not joined yet.
     invites: [{ type: String, trim: true, lowercase: true }],

     // ADDED: Store the selected role for each invitation.
     inviteDetails: [
       {
         email: { type: String, required: true, trim: true, lowercase: true },
         role: {
           type: String,
           enum: [
             'member',
             'developer',
             'observer',
             'designer',
             'senior developer',
             'junior developer',
             'ui designer',
             'tester',
             'project manager',
           ],
           default: 'member',
         },
         invitedAt: { type: Date, default: Date.now },
         _id: false,
       },
     ],

     // PLACEHOLDER task numbers. The Kanban board has its own Task model, so until
     // that exists these stay as plain numbers (you can edit them in Compass to test).
     tasksTotal: { type: Number, default: 0, min: 0 },
     tasksDone: { type: Number, default: 0, min: 0 },
     tasksOverdue: { type: Number, default: 0, min: 0 },
   },
   { timestamps: true } // adds createdAt and updatedAt for us
 );

 // Every query looks for projects by member email (and archived / order),
 // so this index makes those lookups quick.
 projectSchema.index({ 'members.email': 1, archived: 1, order: 1 });

 // The placeholder task numbers saved on the project itself (used until a Task model exists).
 projectSchema.methods.getPlaceholderCounts = function () {
   return { total: this.tasksTotal, done: this.tasksDone, overdue: this.tasksOverdue };
 };

 // Works out the three numbers shown in the popup from { total, done, overdue }.
 projectSchema.methods.getTaskStats = function (counts = this.getPlaceholderCounts()) {
   const onTrack = counts.total - counts.done - counts.overdue;
   return {
     total: counts.total,
     onTrack: Math.max(onTrack, 0),
     overdue: counts.overdue,
   };
 };

 // The delete rule: all tasks finished OR no other team members.
 projectSchema.methods.canBeDeleted = function (counts = this.getPlaceholderCounts()) {
   const allTasksDone = counts.done >= counts.total;
   const onlyOneMember = this.members.length <= 1;
   return allTasksDone || onlyOneMember;
 };

 module.exports = mongoose.model('Project', projectSchema);
