using System.Reflection;
using JourneyBook.Application.Projects;
using JourneyBook.Domain.Entities;
using JourneyBook.Infrastructure.Migrations;
using JourneyBook.Infrastructure.Persistence;
using JourneyBook.Infrastructure.Projects;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.EntityFrameworkCore.Migrations.Operations;

namespace JourneyBook.Tests;

public class ProjectChallengeTests
{
    [Fact]
    public void T01_project_defaults_off_and_update_choice_sets_keeps_and_clears()
    {
        var project = new Project { Name = "Test" };
        Assert.False(project.Challenge);
        var apply = typeof(ProjectService).GetMethod("ApplyChallenge", BindingFlags.Static | BindingFlags.NonPublic)!;
        apply.Invoke(null, [project, true]);
        Assert.True(project.Challenge);
        apply.Invoke(null, [project, null]);
        Assert.True(project.Challenge);
        apply.Invoke(null, [project, false]);
        Assert.False(project.Challenge);
        Assert.Null(new UpdateProjectRequest("N", "S", "Portrait", 0, new MarginsDto(0, 0, 0, 0)).Challenge);
    }

    [Fact]
    public void T02_project_response_defaults_off_and_carries_saved_value()
    {
        Assert.False(new ProjectResponse(Guid.Empty, "N", "S", "Portrait", 0,
            new MarginsDto(0, 0, 0, 0), null, default, default).Challenge);

        var project = new Project { Name = "Test", Challenge = true };
        var map = typeof(ProjectService).GetMethod("ToResponse", BindingFlags.Static | BindingFlags.NonPublic)!;
        var response = (ProjectResponse)map.Invoke(null, [project])!;
        Assert.True(response.Challenge);
    }

    [Fact]
    public void T03_migration_adds_and_drops_non_nullable_default_false_column()
    {
        var migration = new AddProjectChallenge();
        Assert.Equal("20261207120000_AddProjectChallenge", migration.GetType()
            .GetCustomAttribute<MigrationAttribute>()!.Id);
        var upBuilder = new MigrationBuilder("Npgsql.EntityFrameworkCore.PostgreSQL");
        typeof(AddProjectChallenge).GetMethod("Up", BindingFlags.Instance | BindingFlags.NonPublic)!
            .Invoke(migration, [upBuilder]);
        var added = Assert.IsType<AddColumnOperation>(Assert.Single(upBuilder.Operations));
        Assert.Equal("Challenge", added.Name);
        Assert.Equal(typeof(bool), added.ClrType);
        Assert.False(added.IsNullable);
        Assert.Equal(false, added.DefaultValue);

        var downBuilder = new MigrationBuilder("Npgsql.EntityFrameworkCore.PostgreSQL");
        typeof(AddProjectChallenge).GetMethod("Down", BindingFlags.Instance | BindingFlags.NonPublic)!
            .Invoke(migration, [downBuilder]);
        Assert.Equal("Challenge", Assert.IsType<DropColumnOperation>(Assert.Single(downBuilder.Operations)).Name);
    }

    [Fact]
    public void T04_model_snapshot_project_challenge_is_non_nullable_false_by_default()
    {
        var options = new DbContextOptionsBuilder<JourneyBookDbContext>()
            .UseNpgsql("Host=localhost;Database=journeybook;Username=journeybook;Password=journeybook",
                npgsql => npgsql.UseNetTopologySuite()).Options;
        using var context = new JourneyBookDbContext(options);
        var property = context.Model.FindEntityType(typeof(Project))!.FindProperty(nameof(Project.Challenge))!;
        Assert.Equal(typeof(bool), property.ClrType);
        Assert.False(property.IsNullable);
        Assert.Equal(false, property.GetDefaultValue());
    }
}
